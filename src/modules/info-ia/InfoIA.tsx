import React, { useState, useRef, useCallback, useEffect, useMemo } from "react";
import {
  Activity,
  Camera,
  CameraOff,
  AlertTriangle,
  Loader2,
  Terminal,
  BedSingle,
  ChevronLeft,
  ChevronRight,
  Plus,
} from "lucide-react";
import {
  BarChart,
  Bar,
  Cell,
  LabelList,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { TopBar } from "../../shared/components";
import { Bed } from "../../types";
import { moodMeta, clinicalData, beds as mockBeds } from "../../config/mockData";
import {
  useExpressoes,
  useInternacoes,
  useEventosNeurologicos,
  registrarEventoNeurologico,
  useResumoEmocoes,
  type PeriodoEmocoes,
} from "../../hooks";
import { infoIAStyles as styles } from "./InfoIA.styles";
import { COLORS } from "../../config/colors";
import { detectEmotion, captureFrame, dataUrlToBase64 } from "../../lib/detection";
import { TestAiModal } from "../../components/modals/TestAiModal";
import { InfoIAProps } from "./info-ia.types";
import { toast } from "sonner";

type CameraState = "idle" | "starting" | "active" | "error";

const calcularIdade = (dataNascimento?: string | null): number => {
  if (!dataNascimento) return 0;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dataNascimento);
  if (!match) return 0;
  const hoje = new Date();
  let idade = hoje.getFullYear() - Number(match[1]);
  const mes = hoje.getMonth() - (Number(match[2]) - 1);
  if (mes < 0 || (mes === 0 && hoje.getDate() < Number(match[3]))) idade -= 1;
  return idade >= 0 ? idade : 0;
};

const calcularTempoInternacao = (dataInternacao?: string | null): string => {
  if (!dataInternacao) return "Desconhecida";
  const inicio = new Date(dataInternacao);
  if (isNaN(inicio.getTime())) return "Desconhecida";
  const diffMs = Date.now() - inicio.getTime();
  const diffDias = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDias <= 0) return "Hoje";
  if (diffDias === 1) return "1 dia";
  return `${diffDias} dias`;
};

export const InfoIA: React.FC<InfoIAProps> = ({ bed, onBack, onSelectBed }) => {
  const [currentBed, setCurrentBed] = useState<Bed>(bed);

  const { data: internacoes = [] } = useInternacoes();

  const availableBeds = useMemo(() => {
    if (internacoes && internacoes.length > 0) {
      const dbBeds = internacoes.map((int: any) => ({
        id: String(int.leito?.numero ?? "??"),
        internacaoId: String(int.id),
        name: int.paciente?.nome || "Desconhecido",
        hr: 78,
        hrSeries: [72, 75, 76, 78, 80, 78],
        mood: "neutro" as import("../../types").MoodType,
        conf: 90,
        risk: (int.risco || "normal") as import("../../types").RiskLevel,
        acordado: true,
        ts: "agora",
        status: (int.ativo ? "internado" : "alta") as import("../../types").PatientStatus,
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
          dataInternacao: int.data_internacao,
          medico: int.medico?.nome,
          observacoes: int.observacoes,
        },
      }));
      if (!dbBeds.some((b) => b.id === currentBed.id)) {
        return [currentBed, ...dbBeds];
      }
      return dbBeds;
    }
    return mockBeds;
  }, [internacoes, currentBed]);

  useEffect(() => {
    setCurrentBed(bed);
  }, [bed]);

  // Abrindo a tela pelo menu, o leito inicial vem do mock e não tem internação:
  // o mesmo número de leito no Supabase assume o posto para a detecção funcionar.
  useEffect(() => {
    if (currentBed.internacaoId || internacoes.length === 0) return;
    const match = availableBeds.find((b) => b.id === currentBed.id && b.internacaoId);
    if (match) setCurrentBed(match);
  }, [currentBed, availableBeds, internacoes]);

  const { data: expressions = [] } = useExpressoes(currentBed.internacaoId);

  const [periodoEmocoes, setPeriodoEmocoes] = useState<PeriodoEmocoes>("dia");
  const { resumo: resumoEmocoes, isLoading: resumoLoading } = useResumoEmocoes(
    currentBed.internacaoId,
    periodoEmocoes
  );
  const {
    data: neuroEvents = [],
    isLoading: neuroLoading,
    refetch: refetchNeuroEvents,
  } = useEventosNeurologicos(currentBed.internacaoId, currentBed.id);

  const [neuroTipo, setNeuroTipo] = useState("");
  const [neuroNota, setNeuroNota] = useState("");
  const [isSavingNeuro, setIsSavingNeuro] = useState(false);

  const handleRegistrarEventoNeurologico = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!neuroTipo.trim() || isSavingNeuro) return;

    setIsSavingNeuro(true);
    try {
      await registrarEventoNeurologico({
        internacaoId: currentBed.internacaoId,
        leitoId: currentBed.id,
        tipo: neuroTipo,
        nota: neuroNota,
      });
      setNeuroTipo("");
      setNeuroNota("");
      await refetchNeuroEvents();
      toast.success("Evento neurológico registrado");
    } catch {
      toast.error("Não foi possível registrar o evento.");
    } finally {
      setIsSavingNeuro(false);
    }
  };

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inFlightRef = useRef(false);

  const [cameraState, setCameraState] = useState<CameraState>("idle");
  const [cameraError, setCameraError] = useState<string>("");
  const [detectionError, setDetectionError] = useState<string>("");
  const [isDetecting, setIsDetecting] = useState(false);
  const [detectedEmotion, setDetectedEmotion] = useState<string | null>(null);
  const [detectedConf, setDetectedConf] = useState<number>(0);
  const [, setLastDetectionTs] = useState<string>("");
  const [showTestAiModal, setShowTestAiModal] = useState(false);

  const stopCamera = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraState("idle");
    setIsDetecting(false);
    setDetectedEmotion(null);
    setDetectedConf(0);
    setDetectionError("");
  }, []);

  const handleSwitchBed = (newBed: Bed) => {
    if (cameraState === "active" || cameraState === "starting") {
      stopCamera();
    }
    setCurrentBed(newBed);
    onSelectBed?.(newBed);
  };

  const handlePrevBed = () => {
    const currentIndex = availableBeds.findIndex((b) => b.id === currentBed.id);
    if (currentIndex <= 0) {
      handleSwitchBed(availableBeds[availableBeds.length - 1]!);
    } else {
      handleSwitchBed(availableBeds[currentIndex - 1]!);
    }
  };

  const handleNextBed = () => {
    const currentIndex = availableBeds.findIndex((b) => b.id === currentBed.id);
    if (currentIndex < 0 || currentIndex >= availableBeds.length - 1) {
      handleSwitchBed(availableBeds[0]!);
    } else {
      handleSwitchBed(availableBeds[currentIndex + 1]!);
    }
  };

  const runDetection = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !currentBed.internacaoId || inFlightRef.current) return;
    if (video.readyState < 2) return;

    inFlightRef.current = true;
    setIsDetecting(true);
    try {
      const dataUrl = await captureFrame(video);
      const base64 = dataUrlToBase64(dataUrl);
      const result = await detectEmotion(base64, currentBed.internacaoId);
      setDetectedEmotion(result.Emotion);
      setDetectedConf(Math.round(result.Confidence * 100));
      setDetectionError("");
      setLastDetectionTs(
        new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
      );
    } catch (err: any) {
      setDetectionError(err?.message || "Falha ao consultar a IA");
    } finally {
      inFlightRef.current = false;
      setIsDetecting(false);
    }
  }, [currentBed.internacaoId]);

  const startCamera = useCallback(async () => {
    setCameraError("");
    setDetectionError("");
    setCameraState("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraState("active");
      intervalRef.current = setInterval(runDetection, 3000);
    } catch (err: any) {
      setCameraState("error");
      setCameraError(
        err?.name === "NotAllowedError"
          ? "Permissão de câmera negada."
          : "Não foi possível acessar a câmera."
      );
    }
  }, [runDetection]);

  const liveMood = detectedEmotion
    ? (moodMeta[detectedEmotion] ?? moodMeta["neutro"]!)
    : null;
  const LiveMoodIcon = liveMood?.icon ?? null;

  // Com a câmera ativa, o card mostra o resultado da IA em tempo real. O histórico do
  // Supabase só entra quando não há detecção ao vivo (ex.: gravação indisponível).
  const latestDbExpression = expressions[expressions.length - 1];
  const latestDbMood = latestDbExpression?.emocao ?? latestDbExpression?.mood;
  const mood = liveMood ?? moodMeta[latestDbMood ?? currentBed.mood] ?? moodMeta["neutro"]!;
  const MoodIcon = mood.icon;
  const currentConf = detectedEmotion
    ? detectedConf
    : latestDbExpression?.confianca ?? currentBed.conf;

  const activeInternacao = useMemo(() => {
    return internacoes.find(
      (int: any) =>
        (currentBed.internacaoId && String(int.id) === currentBed.internacaoId) ||
        String(int.leito?.numero) === currentBed.id
    );
  }, [internacoes, currentBed]);

  const mockClinical = clinicalData[currentBed.id];
  const ficha = currentBed.ficha || activeInternacao ? {
    cpf: currentBed.ficha?.cpf || activeInternacao?.paciente?.cpf,
    dataNascimento: currentBed.ficha?.dataNascimento || activeInternacao?.paciente?.data_nascimento,
    diagnostico: currentBed.ficha?.diagnostico || activeInternacao?.diagnostico_principal,
    dataInternacao: currentBed.ficha?.dataEntrada || activeInternacao?.data_internacao,
    medico: currentBed.ficha?.medico || activeInternacao?.medico?.nome,
  } : null;

  const clinical = {
    idade: ficha?.dataNascimento ? calcularIdade(ficha.dataNascimento) : mockClinical?.idade ?? 0,
    internacao: ficha?.dataInternacao ? calcularTempoInternacao(ficha.dataInternacao) : mockClinical?.internacao ?? "Desconhecida",
    diagnostico: ficha?.diagnostico || mockClinical?.diagnostico || "Sem dados",
    medico: ficha?.medico || mockClinical?.medico || "Sem Médico",
    spo2: mockClinical?.spo2 ?? 0,
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden relative">
      <TopBar
        title={`${currentBed.name} (Leito ${currentBed.id})`}
        subtitle="Análise IA e histórico clínico"
        onBack={onBack}
      />

      <div
        className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 sm:px-6 md:px-8 py-2.5 sm:py-3 bg-white border-b shrink-0"
        style={{ borderColor: COLORS.line }}
      >
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <BedSingle size={16} color={COLORS.orange} />
            <span className="hidden sm:inline">Trocar Leito:</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={handlePrevBed}
              className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center border rounded hover:bg-slate-50 text-slate-600 transition-colors"
              title="Leito anterior"
              style={{ borderColor: COLORS.line }}
            >
              <ChevronLeft size={15} />
            </button>

            <select
              value={currentBed.id}
              onChange={(e) => {
                const selected = availableBeds.find((b) => b.id === e.target.value);
                if (selected) handleSwitchBed(selected);
              }}
              className="h-7 sm:h-8 px-2 text-xs sm:text-[13px] font-semibold border rounded bg-white text-slate-800 outline-none cursor-pointer hover:border-slate-400 transition-colors max-w-[190px] sm:max-w-[260px] truncate"
              style={{ borderColor: COLORS.line }}
            >
              {availableBeds.map((b) => (
                <option key={b.id} value={b.id}>
                  Leito {b.id} — {b.name}
                </option>
              ))}
            </select>

            <button
              onClick={handleNextBed}
              className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center border rounded hover:bg-slate-50 text-slate-600 transition-colors"
              title="Próximo leito"
              style={{ borderColor: COLORS.line }}
            >
              <ChevronRight size={15} />
            </button>
          </div>

          <span
            className="px-2 py-0.5 rounded text-[11px] font-semibold capitalize"
            style={{
              background:
                currentBed.risk === "critical"
                  ? `${COLORS.red}18`
                  : currentBed.risk === "attention"
                  ? `${COLORS.orange}18`
                  : `${COLORS.green}18`,
              color:
                currentBed.risk === "critical"
                  ? COLORS.red
                  : currentBed.risk === "attention"
                  ? COLORS.orange
                  : COLORS.green,
            }}
          >
            {currentBed.risk === "critical"
              ? "Crítico"
              : currentBed.risk === "attention"
              ? "Atenção"
              : "Estável"}
          </span>
        </div>

        <button
          onClick={() => setShowTestAiModal(true)}
          className="h-7 sm:h-8 px-3 text-xs sm:text-[12.5px] font-semibold rounded flex items-center gap-1.5 text-white transition-opacity hover:opacity-90 ml-auto"
          style={{ background: COLORS.orange }}
          title="Testar IA com imagem"
        >
          <Terminal size={13} />
          Testar IA
        </button>
      </div>

      <div className="flex-1 flex flex-col lg:grid lg:grid-cols-2 gap-4 lg:gap-6 px-3 sm:px-6 md:px-8 py-4 sm:py-7 overflow-y-auto lg:overflow-hidden">
        <div className="flex flex-col gap-4 lg:overflow-y-auto">
          <div className="bg-white border p-3.5 sm:p-4" style={styles.card}>
            <div className="flex items-center justify-between mb-3">
              <div>
                <p className="text-xs" style={styles.patientInfoLabel}>
                  Idade: {clinical.idade} | Internação: {clinical.internacao}
                </p>
                <p className="font-semibold text-xs sm:text-sm" style={styles.patientInfoTitle}>
                  {clinical.diagnostico}
                </p>
                <p className="text-xs mt-1" style={styles.patientInfoLabel}>
                  Médico: {clinical.medico}
                </p>
              </div>
              <div className="flex items-center gap-2 p-2 sm:p-3" style={styles.moodBox}>
                <MoodIcon size={16} color={mood.color} />
                <span className="text-[11px] sm:text-xs font-semibold" style={styles.moodText}>
                  {mood.label} ({currentConf}%)
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white border p-3.5 sm:p-4" style={styles.card}>
            <div className="flex items-start justify-between gap-2 mb-3">
              <div>
                <p className="kicker text-xs" style={styles.chartTitle}>
                  Emoções mais frequentes
                </p>
                <p className="text-[11px] mt-0.5" style={{ color: COLORS.slateSoft }}>
                  {periodoEmocoes === "dia" ? "Últimas 24 horas" : "Últimos 7 dias"}
                </p>
              </div>
              <div
                className="flex items-center gap-1 border p-0.5 rounded shrink-0"
                style={{ background: COLORS.bg, borderColor: COLORS.line }}
              >
                {(["dia", "semana"] as PeriodoEmocoes[]).map((p) => (
                  <button
                    key={p}
                    onClick={() => setPeriodoEmocoes(p)}
                    aria-pressed={periodoEmocoes === p}
                    className="h-6 px-2.5 rounded-md text-[11px] font-semibold capitalize"
                    style={{
                      background: periodoEmocoes === p ? COLORS.orange : "transparent",
                      color: periodoEmocoes === p ? "#FFFFFF" : COLORS.slate,
                    }}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            {resumoEmocoes.length === 0 ? (
              <div className="flex items-center justify-center" style={{ height: 180 }}>
                <p className="text-xs text-center px-4" style={{ color: COLORS.slateSoft }}>
                  {resumoLoading
                    ? "Carregando emoções…"
                    : "Nenhuma emoção registrada no período."}
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={resumoEmocoes} margin={{ top: 16, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={styles.chartGrid} />
                  <XAxis
                    dataKey="label"
                    stroke={styles.chartAxis}
                    style={{ fontSize: 11 }}
                    interval={0}
                  />
                  <YAxis stroke={styles.chartAxis} style={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={styles.chartTooltip}
                    formatter={(value) => [`${value} detecções`, "Total"]}
                  />
                  <Bar dataKey="total" name="Detecções" radius={[3, 3, 0, 0]} maxBarSize={56}>
                    <LabelList
                      dataKey="total"
                      position="top"
                      style={{ fontSize: 11, fill: COLORS.slate }}
                    />
                    {resumoEmocoes.map((item) => (
                      <Cell key={item.emocao} fill={item.cor} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="bg-white border p-3.5 sm:p-4" style={styles.card}>
            <div className="flex items-center justify-between gap-2 mb-1">
              <p className="kicker text-xs" style={styles.chartTitle}>
                Eventos Neurológicos
              </p>
              <span
                className="text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0"
                style={{ background: COLORS.orangeSoft, color: COLORS.orangeDark }}
              >
                Registro manual
              </span>
            </div>
            <p className="text-[11px] mb-3" style={{ color: COLORS.slateSoft }}>
              A IA ainda não detecta estes eventos. O médico registra o ocorrido e sua anotação.
            </p>

            <form onSubmit={handleRegistrarEventoNeurologico} className="flex flex-col gap-2 mb-3">
              <input
                list="neuro-event-options"
                value={neuroTipo}
                onChange={(e) => setNeuroTipo(e.target.value)}
                placeholder="Evento observado (ex.: tremor leve, espasmo, convulsão)"
                className="h-8 px-2 text-xs border rounded outline-none focus:border-slate-400"
                style={{ borderColor: COLORS.line, color: COLORS.ink }}
              />
              <datalist id="neuro-event-options">
                <option value="Tremor leve" />
                <option value="Tremor moderado" />
                <option value="Espasmo muscular" />
                <option value="Convulsão" />
                <option value="Rigidez muscular" />
                <option value="Sonolência excessiva" />
              </datalist>
              <textarea
                value={neuroNota}
                onChange={(e) => setNeuroNota(e.target.value)}
                rows={2}
                placeholder="Anotação do médico (duração, membro afetado, contexto...)"
                className="px-2 py-1.5 text-xs border rounded outline-none resize-none focus:border-slate-400"
                style={{ borderColor: COLORS.line, color: COLORS.ink }}
              />
              <button
                type="submit"
                disabled={!neuroTipo.trim() || isSavingNeuro}
                className="h-8 px-3 text-xs font-semibold rounded flex items-center justify-center gap-1.5 text-white disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ background: COLORS.orange }}
              >
                {isSavingNeuro ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                Registrar evento
              </button>
            </form>

            {neuroLoading ? (
              <p className="text-[11px]" style={{ color: COLORS.slateSoft }}>
                Carregando eventos…
              </p>
            ) : neuroEvents.length === 0 ? (
              <p className="text-[11px]" style={{ color: COLORS.slateSoft }}>
                Nenhum evento registrado para este leito.
              </p>
            ) : (
              <div className="space-y-2">
                {neuroEvents.map((evt) => (
                  <div key={evt.id} className="flex items-start gap-2 p-2" style={styles.eventRow}>
                    <Activity size={14} color={styles.eventIconColor} className="mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold" style={styles.eventTitle}>
                          {evt.tipo}
                        </p>
                        <p className="text-[10px] shrink-0" style={styles.eventTime}>
                          {evt.criadoEm}
                        </p>
                      </div>
                      {evt.nota && (
                        <p
                          className="text-[11px] mt-0.5 whitespace-pre-wrap break-words"
                          style={{ color: COLORS.slate }}
                        >
                          {evt.nota}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-4 lg:overflow-y-auto">
          <div className="bg-white border p-3.5 sm:p-4 flex flex-col gap-3" style={styles.card}>
            <div className="flex items-center justify-between">
              <p className="kicker text-xs" style={styles.chartTitle}>
                Monitoramento em Tempo Real
              </p>
              <div className="flex items-center gap-1.5">
                {cameraState === "active" && (
                  <>
                    <span
                      className="w-2 h-2 rounded-full animate-pulse"
                      style={{ background: COLORS.orange }}
                    />
                    <span className="text-[11px] font-semibold" style={{ color: COLORS.orange }}>
                      AO VIVO
                    </span>
                  </>
                )}
                {cameraState === "starting" && (
                  <span className="text-[11px]" style={{ color: COLORS.orange }}>
                    Iniciando…
                  </span>
                )}
                {cameraState === "idle" && (
                  <span className="text-[11px]" style={styles.patientInfoLabel}>
                    Câmera inativa
                  </span>
                )}
                {cameraState === "error" && (
                  <span className="text-[11px] font-semibold" style={{ color: COLORS.red }}>
                    Erro
                  </span>
                )}
              </div>
            </div>

            <div
              className="relative w-full overflow-hidden flex items-center justify-center rounded"
              style={{ aspectRatio: "4/3", minHeight: 180, background: COLORS.orangePainel }}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
                style={{
                  display: cameraState === "active" ? "block" : "none",
                  transform: "scaleX(-1)",
                }}
              />

              {cameraState !== "active" && (
                <div className="flex flex-col items-center gap-2" style={{ color: COLORS.orangeSoft }}>
                  {cameraState === "starting" ? (
                    <Loader2 size={28} className="animate-spin" />
                  ) : cameraState === "error" ? (
                    <AlertTriangle size={28} color={COLORS.red} />
                  ) : (
                    <CameraOff size={28} />
                  )}
                  <span className="text-xs text-center px-4">
                    {cameraState === "error"
                      ? cameraError
                      : cameraState === "starting"
                      ? "Acessando câmera…"
                      : "Câmera desligada"}
                  </span>
                </div>
              )}

              {cameraState === "active" && isDetecting && (
                <div className="absolute bottom-2 right-2 flex items-center gap-1 bg-black/50 px-2 py-1 rounded">
                  <Loader2 size={12} color="white" className="animate-spin" />
                  <span className="text-[10px] text-white">Analisando…</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {cameraState === "idle" || cameraState === "error" ? (
                <button
                  onClick={startCamera}
                  className="flex-1 py-2 sm:py-2.5 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
                  style={{ background: COLORS.orange }}
                >
                  <Camera size={15} /> Ligar Câmera
                </button>
              ) : (
                <button
                  onClick={stopCamera}
                  className="flex-1 py-2 sm:py-2.5 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 border transition-colors hover:bg-black/5"
                  style={{ borderColor: COLORS.line, color: COLORS.ink }}
                >
                  <CameraOff size={15} /> Desligar Câmera
                </button>
              )}
            </div>

            {liveMood && LiveMoodIcon && (
              <div
                className="flex items-center gap-2 p-2.5 sm:p-3 border border-l-4"
                style={{
                  background: COLORS.bg,
                  borderLeftColor: liveMood.color,
                }}
              >
                <LiveMoodIcon size={18} color={liveMood.color} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold" style={{ color: COLORS.ink }}>
                    Fisiológico: {detectedEmotion === "dormindo" ? "Dormindo" : "Acordado"}
                  </p>
                  <p className="text-[11px]" style={{ color: COLORS.slate }}>
                    {detectedEmotion === "dormindo"
                      ? "Emoção não avaliada durante o sono."
                      : `Emoção: ${liveMood.label}${detectedConf ? ` (${detectedConf}%)` : ""}`}
                  </p>
                </div>
              </div>
            )}

            {cameraState === "active" && !currentBed.internacaoId && (
              <p className="text-[11px]" style={{ color: COLORS.red }}>
                Este leito não tem internação ativa. Escolha um leito monitorado no seletor acima.
              </p>
            )}

            {detectionError && (
              <p className="text-[11px]" style={{ color: COLORS.red }}>
                Erro na detecção: {detectionError}
              </p>
            )}
          </div>
        </div>
      </div>

      {showTestAiModal && (
        <TestAiModal open={showTestAiModal} onClose={() => setShowTestAiModal(false)} />
      )}
    </div>
  );
};
