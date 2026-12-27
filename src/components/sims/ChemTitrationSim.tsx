import React, { useEffect, useMemo, useState } from 'react';
import { SimulatorPlayer } from '../SimulatorPlayer';

interface ChemTitrationSimProps {
  onOpenFormulaHint: (q: string) => void;
}

const VA_ML = 25;
const CA = 0.1;
const CB = 0.1;
const PKA = 4.76; // CH3COOH
const KA = Math.pow(10, -PKA);

function calcPh(vbMl: number, acidType: 'strong' | 'weak'): number {
  const va = VA_ML / 1000;
  const vb = vbMl / 1000;
  const totalV = va + vb;
  const na = CA * va;
  const nb = CB * vb;

  if (acidType === 'strong') {
    if (Math.abs(na - nb) < 1e-7) return 7.0;
    if (na > nb) {
      const h = (na - nb) / totalV;
      return Math.max(0.5, -Math.log10(h));
    }
    const oh = (nb - na) / totalV;
    return Math.min(13.5, 14 + Math.log10(oh));
  }

  // Weak acid CH3COOH + NaOH
  if (vbMl <= 0.01) {
    const h = Math.sqrt(KA * CA);
    return -Math.log10(h);
  }
  if (nb < na - 1e-6) {
    // Buffer region (Henderson-Hasselbalch)
    const ratio = nb / (na - nb);
    return PKA + Math.log10(ratio);
  }
  if (Math.abs(nb - na) <= 1e-6) {
    // Equivalence point: CH3COO- hydrolysis
    const cSalt = na / totalV;
    const kb = 1e-14 / KA;
    const oh = Math.sqrt(kb * cSalt);
    return 14 + Math.log10(oh);
  }
  const oh = (nb - na) / totalV;
  return Math.min(13.5, 14 + Math.log10(oh));
}

function getIndicatorAppearance(
  ph: number,
  indicator: 'phenol' | 'methyl'
): { fill: string; label: string } {
  if (indicator === 'phenol') {
    if (ph < 8.2) return { fill: '#E2E8F0', label: 'Không màu (pH < 8,2)' };
    if (ph <= 10.0) return { fill: '#F9A8D4', label: 'Hồng nhạt bền (Điểm dừng!)' };
    return { fill: '#EC4899', label: 'Hồng đậm (Dư NaOH)' };
  }
  // Methyl orange (3.1 - 4.4)
  if (ph < 3.1) return { fill: '#F43F5E', label: 'Đỏ (pH < 3,1)' };
  if (ph <= 4.4) return { fill: '#F59E0B', label: 'Da cam (3,1 – 4,4)' };
  return { fill: '#FACC15', label: 'Vàng (pH > 4,4)' };
}

const TITRATION_STAGES = [
  { vol: 0, label: 'Bước 1: Dung dịch axit ban đầu (V_NaOH = 0 mL)' },
  { vol: 12.5, label: 'Bước 2: Nửa điểm tương đương (V = 12,5 mL)' },
  { vol: 25, label: 'Bước 3: Điểm tương đương (V_tđ = 25,0 mL)' },
  { vol: 38, label: 'Bước 4: Sau điểm tương đương (Dư NaOH)' },
];

export const ChemTitrationSim: React.FC<ChemTitrationSimProps> = ({
  onOpenFormulaHint,
}) => {
  const [acidType, setAcidType] = useState<'weak' | 'strong'>('weak');
  const [indicator, setIndicator] = useState<'phenol' | 'methyl'>('phenol');
  const [vol, setVol] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setVol((v) => {
        if (v >= 45) {
          setIsPlaying(false);
          return 45;
        }
        return +(v + 1).toFixed(1);
      });
    }, 180);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const currentPh = useMemo(() => calcPh(vol, acidType), [vol, acidType]);
  const eqPh = useMemo(() => calcPh(25, acidType), [acidType]);
  const indState = getIndicatorAppearance(currentPh, indicator);

  const stageIdx =
    vol < 6 ? 0 : vol < 23 ? 1 : vol <= 27 ? 2 : 3;

  const stepDesc =
    stageIdx === 0
      ? acidType === 'weak'
        ? `Ban đầu chỉ có 25 mL CH₃COOH 0,10 M (axit yếu, pKa = 4,76) nên pH xuất phát khoảng ${calcPh(0, 'weak').toFixed(2)}, cao hơn HCl 0,10 M (pH = 1,00).`
        : 'Ban đầu có 25 mL HCl 0,10 M phân li hoàn toàn nên [H⁺] = 0,10 M ⇒ pH = 1,00.'
      : stageIdx === 1
        ? acidType === 'weak'
          ? 'Vùng DUNG DỊCH ĐỆM (CH₃COOH / CH₃COONa): đường cong phẳng dần! Tại đúng V = 12,5 mL (nửa điểm tương đương), [CH₃COO⁻] = [CH₃COOH] ⇒ pH = pKa = 4,76.'
          : 'NaOH trung hòa dần HCl nhưng H⁺ vẫn còn dư nhiều nên pH tăng rất chậm trước khi chạm bước nhảy.'
        : stageIdx === 2
          ? acidType === 'weak'
            ? `Tại điểm tương đương V = 25,0 mL, dung dịch chứa muối CH₃COONa bị thủy phân tạo OH⁻ nên pH = ${eqPh.toFixed(2)} > 7! Bước nhảy pH nằm trong vùng kiềm nhẹ → Phenolphthalein đổi màu cực chuẩn.`
            : 'Tại điểm tương đương V = 25,0 mL, dung dịch chỉ còn NaCl trung tính ⇒ pH = 7,00. Bước nhảy rất dài (pH 3,3 → 10,7) nên cả hai chỉ thị đều dùng được.'
          : 'Dung dịch đã dư bazơ mạnh NaOH nên pH tăng nhanh và tiến dần tiệm cận vùng pH 12–13.';

  // Build SVG path for titration curve
  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let v = 0; v <= 45; v += 0.5) {
      const ph = calcPh(v, acidType);
      const x = 255 + (v / 45) * 340;
      const y = 290 - (ph / 14) * 245;
      pts.push(`${v === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [acidType]);

  const curX = 255 + (vol / 45) * 340;
  const curY = 290 - (currentPh / 14) * 245;
  const eqX = 255 + (25 / 45) * 340;
  const eqY = 290 - (eqPh / 14) * 245;

  const bandTopPh = indicator === 'phenol' ? 10.0 : 4.4;
  const bandBotPh = indicator === 'phenol' ? 8.2 : 3.1;
  const bandY = 290 - (bandTopPh / 14) * 245;
  const bandH = ((bandTopPh - bandBotPh) / 14) * 245;

  return (
    <SimulatorPlayer
      subject="Hóa học"
      title="Chuẩn độ Axit – Bazơ & Đường cong pH"
      equation={
        acidType === 'weak'
          ? 'CH₃COOH + NaOH → CH₃COONa + H₂O'
          : 'HCl + NaOH → NaCl + H₂O'
      }
      stepIndex={stageIdx}
      totalSteps={TITRATION_STAGES.length}
      stepLabel={TITRATION_STAGES[stageIdx].label}
      stepDescription={stepDesc}
      isPlaying={isPlaying}
      onTogglePlay={() => {
        if (vol >= 45) setVol(0);
        setIsPlaying((p) => !p);
      }}
      onStepForward={() => {
        setIsPlaying(false);
        const nextStage = (stageIdx + 1) % TITRATION_STAGES.length;
        setVol(TITRATION_STAGES[nextStage].vol);
      }}
      onStepBack={() => {
        setIsPlaying(false);
        const prevStage =
          (stageIdx - 1 + TITRATION_STAGES.length) % TITRATION_STAGES.length;
        setVol(TITRATION_STAGES[prevStage].vol);
      }}
      onReset={() => {
        setIsPlaying(false);
        setVol(0);
      }}
      formulaHintQuery="Dung dịch đệm"
      onOpenFormulaHint={onOpenFormulaHint}
      metrics={[
        { label: 'Thể tích NaOH nhỏ vào', value: `${vol.toFixed(1)} mL`, tone: 'teal' },
        { label: 'Giá trị pH hiện tại', value: currentPh.toFixed(2), tone: currentPh > 8 ? 'rose' : 'teal' },
        { label: 'pH điểm tương đương', value: `${eqPh.toFixed(2)} (25 mL)`, tone: 'amber' },
        { label: 'Màu chỉ thị', value: indState.label.split(' (')[0], tone: 'default' },
      ]}
      examTrap="Bẫy kinh điển: Nhiều học sinh nghĩ mọi phản ứng chuẩn độ axit–bazơ đều có điểm tương đương tại pH = 7! Thực tế chuẩn độ axit yếu (CH₃COOH) bằng NaOH có pH_tđ ≈ 8,72 (> 7) vì anion CH₃COO⁻ thủy phân, nên BẮT BUỘC chọn Phenolphthalein (8,2–10) chứ không chọn Methyl da cam."
      controls={
        <div className="space-y-4">
          {/* Acid Type Toggle */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold">Dung dịch axit trong bình (25 mL · 0,10 M)</div>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl surface-soft border">
              <button
                type="button"
                onClick={() => setAcidType('weak')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  acidType === 'weak'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                Axit yếu CH₃COOH
              </button>
              <button
                type="button"
                onClick={() => setAcidType('strong')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  acidType === 'strong'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                Axit mạnh HCl
              </button>
            </div>
          </div>

          {/* Indicator Selector */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold">Chất chỉ thị pH</div>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl surface-soft border">
              <button
                type="button"
                onClick={() => setIndicator('phenol')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  indicator === 'phenol'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                Phenolphthalein (8,2–10)
              </button>
              <button
                type="button"
                onClick={() => setIndicator('methyl')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  indicator === 'methyl'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                Methyl da cam (3,1–4,4)
              </button>
            </div>
          </div>

          {/* Volume Slider */}
          <label className="block space-y-1.5 pt-1">
            <div className="flex justify-between text-xs">
              <span className="font-medium">Thể tích NaOH 0,10 M từ Buret</span>
              <span className="font-mono font-bold tabular-nums text-[#0F766E] dark:text-teal-300">
                {vol.toFixed(1)} mL
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={45}
              step={0.5}
              value={vol}
              onChange={(e) => {
                setIsPlaying(false);
                setVol(Number(e.target.value));
              }}
              className="w-full accent-[#0F766E]"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-500">
              <span>0 mL</span>
              <span>12,5 (½ tđ)</span>
              <span>25,0 (TĐ)</span>
              <span>45 mL</span>
            </div>
          </label>

          {acidType === 'weak' && indicator === 'methyl' && (
            <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-200 text-xs">
              ⚠️ Lưu ý: Vùng đổi màu Methyl da cam (3,1–4,4) nằm lệch khỏi bước nhảy pH của CH₃COOH/NaOH ⇒ chuẩn độ sẽ báo sai điểm dừng quá sớm!
            </div>
          )}
        </div>
      }
    >
      <svg
        viewBox="0 0 640 330"
        className="w-full h-auto max-h-[360px]"
        role="img"
        aria-label="Mô phỏng buret chuẩn độ và đường cong pH thời gian thực"
      >
        {/* LEFT: Burette + Erlenmeyer Flask */}
        <g>
          {/* Burette Tube */}
          <rect
            x="92"
            y="18"
            width="24"
            height="122"
            rx="4"
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.45}
            strokeWidth="2"
          />
          <rect
            x="95"
            y={24 + (vol / 45) * 95}
            width="18"
            height={Math.max(8, 112 - (vol / 45) * 95)}
            fill="#38BDF8"
            fillOpacity={0.55}
          />
          {/* Burette Stopcock */}
          <rect x="86" y="142" width="36" height="8" rx="3" fill="#0F766E" />
          <line x1="104" y1="150" x2="104" y2="170" stroke="currentColor" strokeOpacity={0.5} strokeWidth="2.5" />
          {/* Drop animation */}
          {(isPlaying || (vol > 0 && vol < 45)) && (
            <circle cx="104" cy="186" r="3.5" fill="#38BDF8" />
          )}

          {/* Flask */}
          <path
            d="M 86 196 L 122 196 L 122 222 L 158 292 Q 162 302 150 302 L 58 302 Q 46 302 50 292 L 86 222 Z"
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.5}
            strokeWidth="2.5"
          />
          {/* Liquid inside flask */}
          <path
            d="M 67 262 L 141 262 L 155 292 Q 158 299 149 299 L 59 299 Q 50 299 53 292 Z"
            fill={indState.fill}
            fillOpacity={0.85}
          />
          <text
            x="104"
            y="286"
            textAnchor="middle"
            className="fill-slate-900 font-mono text-[11px] font-bold"
          >
            pH {currentPh.toFixed(2)}
          </text>
          <text
            x="104"
            y="320"
            textAnchor="middle"
            className="fill-slate-600 dark:fill-slate-300 text-[11px] font-semibold"
          >
            {indState.label}
          </text>
        </g>

        {/* RIGHT: Live pH Titration Curve */}
        <g>
          {/* Indicator Band */}
          <rect
            x="255"
            y={bandY}
            width="340"
            height={bandH}
            fill={indicator === 'phenol' ? '#EC4899' : '#F59E0B'}
            fillOpacity={0.16}
          />
          <text
            x="592"
            y={bandY + 13}
            textAnchor="end"
            className={`font-mono text-[10px] font-bold ${
              indicator === 'phenol'
                ? 'fill-pink-600 dark:fill-pink-300'
                : 'fill-amber-700 dark:fill-amber-300'
            }`}
          >
            Vùng đổi màu chỉ thị
          </text>

          {/* Grid & Axes */}
          {[0, 2, 4, 7, 10, 12, 14].map((phTick) => {
            const y = 290 - (phTick / 14) * 245;
            return (
              <g key={phTick}>
                <line
                  x1="255"
                  y1={y}
                  x2="595"
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={phTick === 7 ? 0.3 : 0.1}
                  strokeDasharray={phTick === 7 ? '4 4' : undefined}
                />
                <text
                  x="246"
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
                >
                  {phTick}
                </text>
              </g>
            );
          })}
          {[0, 12.5, 25, 37.5, 45].map((vTick) => {
            const x = 255 + (vTick / 45) * 340;
            return (
              <g key={vTick}>
                <line
                  x1={x}
                  y1="45"
                  x2={x}
                  y2="290"
                  stroke="currentColor"
                  strokeOpacity={vTick === 25 ? 0.3 : 0.1}
                  strokeDasharray={vTick === 25 ? '4 4' : undefined}
                />
                <text
                  x={x}
                  y="306"
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
                >
                  {vTick}
                </text>
              </g>
            );
          })}

          {/* Axes lines */}
          <line x1="255" y1="40" x2="255" y2="290" stroke="currentColor" strokeOpacity={0.55} strokeWidth="1.5" />
          <line x1="255" y1="290" x2="600" y2="290" stroke="currentColor" strokeOpacity={0.55} strokeWidth="1.5" />
          <text x="234" y="34" className="fill-slate-600 dark:fill-slate-300 font-mono text-[11px] font-bold">
            pH
          </text>
          <text x="425" y="324" textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 font-mono text-[11px] font-bold">
            V_NaOH (mL)
          </text>

          {/* Half-Equivalence Buffer Marker for weak acid */}
          {acidType === 'weak' && (
            <g>
              <circle
                cx={255 + (12.5 / 45) * 340}
                cy={290 - (PKA / 14) * 245}
                r="4.5"
                fill="#0284C7"
              />
              <text
                x={255 + (12.5 / 45) * 340 + 8}
                y={290 - (PKA / 14) * 245 + 14}
                className="fill-sky-700 dark:fill-sky-300 font-mono text-[10px] font-bold"
              >
                Vùng đệm: pH = pKa = 4,76
              </text>
            </g>
          )}

          {/* Curve */}
          <path d={curvePath} fill="none" stroke="#0F766E" strokeWidth="3" />

          {/* Equivalence Point */}
          <circle cx={eqX} cy={eqY} r="5.5" fill="#E11D48" />
          <text
            x={eqX + 8}
            y={eqY - 6}
            className="fill-[#E11D48] dark:fill-rose-400 font-mono text-[10px] font-bold"
          >
            TĐ ({eqPh.toFixed(2)})
          </text>

          {/* Current Point */}
          <circle
            cx={curX}
            cy={curY}
            r="7"
            fill="#FFFFFF"
            stroke="#0F766E"
            strokeWidth="3"
          />
        </g>
      </svg>
    </SimulatorPlayer>
  );
};
