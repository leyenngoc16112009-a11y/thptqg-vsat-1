import React, { useEffect, useState } from 'react';
import { Flame, Snowflake, ArrowDownToLine, ArrowUpFromLine, Zap } from 'lucide-react';
import { SimulatorPlayer } from '../SimulatorPlayer';

interface ChemLeChatelierSimProps {
  onOpenFormulaHint: (q: string) => void;
}

const HABER_STAGES = [
  {
    label: 'Bước 1: Trạng thái cân bằng ban đầu (450°C · 200 atm)',
    desc: 'Ở trạng thái cân bằng, tốc độ phản ứng thuận bằng tốc độ phản ứng nghịch (v_thuận = v_nghịch). Tổng mol khí vế trái là 4 mol (1 N₂ + 3 H₂), vế phải là 2 mol (2 NH₃).',
  },
  {
    label: 'Bước 2: Nén Piston (Tăng áp suất P)',
    desc: 'Theo nguyên lý Le Chatelier, tăng áp suất làm cân bằng chuyển dịch theo chiều GIẢM số mol khí (4 mol → 2 mol), tức CHIỀU THUẬN → tăng hiệu suất tạo NH₃.',
  },
  {
    label: 'Bước 3: Đun nóng hệ (Tăng nhiệt độ T)',
    desc: 'Phản ứng tổng hợp NH₃ tỏa nhiệt (ΔrH° = −92 kJ < 0). Khi tăng nhiệt độ, cân bằng chuyển dịch theo chiều THU nhiệt (CHIỀU NGHỊCH) → giảm % NH₃ nhưng tốc độ phản ứng tăng nhanh hơn.',
  },
  {
    label: 'Bước 4: Dùng Xúc tác Fe (Không chuyển dịch cân bằng!)',
    desc: 'Bột sắt (Fe) làm giảm năng lượng hoạt hóa nên tăng tốc độ cả chiều thuận và chiều nghịch NHƯ NHAU → hệ đạt cân bằng nhanh hơn nhưng % NH₃ cân bằng KHÔNG ĐỔI.',
  },
];

export const ChemLeChatelierSim: React.FC<ChemLeChatelierSimProps> = ({
  onOpenFormulaHint,
}) => {
  const [step, setStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [tempC, setTempC] = useState(450); // 300..650
  const [pressAtm, setPressAtm] = useState(200); // 50..400
  const [catalystFe, setCatalystFe] = useState(true);
  const [shiftNote, setShiftNote] = useState(
    'Trạng thái chuẩn công nghiệp Haber–Bosch (450°C, 200 atm).'
  );

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setStep((prev) => {
        const next = (prev + 1) % HABER_STAGES.length;
        if (next === 0) {
          setTempC(450);
          setPressAtm(200);
          setShiftNote('Cân bằng chuẩn (450°C, 200 atm).');
        } else if (next === 1) {
          setPressAtm(360);
          setShiftNote('Nén piston ↑P → Chuyển dịch CHIỀU THUẬN (4 mol → 2 mol khí).');
        } else if (next === 2) {
          setTempC(600);
          setShiftNote('Đun nóng ↑T → Chuyển dịch CHIỀU NGHỊCH (chiều thu nhiệt).');
        } else if (next === 3) {
          setTempC(450);
          setPressAtm(200);
          setCatalystFe(true);
          setShiftNote('Xúc tác Fe: Đạt cân bằng nhanh gấp ~3 lần, KHÔNG dịch chuyển cân bằng!');
        }
        return next;
      });
    }, 2600);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  // Approximate Haber-Bosch NH3 equilibrium yield (%)
  const yieldPct = Math.max(
    6,
    Math.min(
      84,
      Math.round(44 + (pressAtm - 200) * 0.14 - (tempC - 450) * 0.18)
    )
  );
  // Time to reach equilibrium (s)
  const reachTime = Math.max(
    1.2,
    +(((650 - tempC) * 0.012 + 4.5) / (catalystFe ? 3.0 : 1.0)).toFixed(1)
  );

  // Piston Y coordinate (higher pressure = deeper piston)
  const pistonY = 66 + ((pressAtm - 50) / 350) * 86;

  // Deterministic particle layout based on yieldPct
  const nh3Count = Math.max(2, Math.round((yieldPct / 100) * 14));
  const reactantCount = Math.max(2, 16 - nh3Count);

  return (
    <SimulatorPlayer
      subject="Hóa học"
      title="Cân bằng Le Chatelier — Tổng hợp NH₃ (Haber–Bosch)"
      equation="N₂(g) + 3H₂(g) ⇌ 2NH₃(g) · ΔrH° = −92 kJ"
      stepIndex={step}
      totalSteps={HABER_STAGES.length}
      stepLabel={HABER_STAGES[step].label}
      stepDescription={`${HABER_STAGES[step].desc} [${shiftNote}]`}
      isPlaying={isPlaying}
      onTogglePlay={() => setIsPlaying((p) => !p)}
      onStepForward={() => setStep((s) => (s + 1) % HABER_STAGES.length)}
      onStepBack={() =>
        setStep((s) => (s - 1 + HABER_STAGES.length) % HABER_STAGES.length)
      }
      onReset={() => {
        setIsPlaying(false);
        setStep(0);
        setTempC(450);
        setPressAtm(200);
        setCatalystFe(true);
        setShiftNote('Đã đặt lại điều kiện chuẩn 450°C, 200 atm.');
      }}
      formulaHintQuery="pH"
      onOpenFormulaHint={onOpenFormulaHint}
      metrics={[
        { label: 'Hiệu suất cân bằng NH₃', value: `${yieldPct}%`, tone: yieldPct >= 45 ? 'teal' : 'rose' },
        { label: 'Áp suất xi-lanh (P)', value: `${pressAtm} atm`, tone: 'amber' },
        { label: 'Nhiệt độ hệ (T)', value: `${tempC} °C`, tone: tempC > 500 ? 'rose' : 'default' },
        { label: 'Thời gian đạt CB (Fe)', value: `${reachTime} s (${catalystFe ? 'Có Fe' : 'Không Fe'})`, tone: 'teal' },
      ]}
      examTrap="Bẫy hay gặp nhất: Thêm chất xúc tác Fe KHÔNG làm chuyển dịch cân bằng và KHÔNG làm tăng hiệu suất % NH₃ ở trạng thái cân bằng — nó chỉ làm tăng tốc độ cả chiều thuận lẫn chiều nghịch như nhau để hệ mau đạt cân bằng. Ngoài ra, hằng số cân bằng Kc CHỈ phụ thuộc vào nhiệt độ T!"
      controls={
        <div className="space-y-3.5">
          {/* Action Buttons: Compress/Expand Piston */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold">Thay đổi áp suất (Piston)</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setPressAtm((p) => Math.min(400, p + 60));
                  setStep(1);
                  setShiftNote('Nén piston (↑P) → Chuyển dịch CHIỀU THUẬN (giảm mol khí).');
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>Nén piston (+P)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setPressAtm((p) => Math.max(50, p - 60));
                  setStep(1);
                  setShiftNote('Giãn piston (↓P) → Chuyển dịch CHIỀU NGHỊCH (tăng mol khí).');
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl surface-soft border hover:border-[#0F766E] text-xs font-semibold cursor-pointer transition-colors"
              >
                <ArrowUpFromLine className="w-3.5 h-3.5" />
                <span>Giãn piston (−P)</span>
              </button>
            </div>
          </div>

          {/* Action Buttons: Heat / Cool */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold">Thay đổi nhiệt độ (ΔrH° &lt; 0 tỏa nhiệt)</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setTempC((t) => Math.min(650, t + 50));
                  setStep(2);
                  setShiftNote('Đun nóng (↑T) → Chuyển dịch CHIỀU NGHỊCH (chiều thu nhiệt).');
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#E11D48] hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Đun nóng (+50°C)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setTempC((t) => Math.max(300, t - 50));
                  setStep(2);
                  setShiftNote('Làm lạnh (↓T) → Chuyển dịch CHIỀU THUẬN (chiều tỏa nhiệt).');
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl surface-soft border hover:border-[#0F766E] text-xs font-semibold cursor-pointer transition-colors"
              >
                <Snowflake className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>Làm lạnh (−50°C)</span>
              </button>
            </div>
          </div>

          {/* Fe Catalyst Toggle */}
          <div className="pt-1 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setCatalystFe((c) => {
                  const next = !c;
                  setStep(3);
                  setShiftNote(
                    next
                      ? 'Đã bật Xúc tác Fe: Đạt cân bằng nhanh hơn, % NH₃ KHÔNG đổi.'
                      : 'Đã tắt Xúc tác Fe: Đạt cân bằng chậm hơn, % NH₃ vẫn giữ nguyên.'
                  );
                  return next;
                });
              }}
              className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                catalystFe
                  ? 'bg-amber-500/15 border-amber-500/50 text-amber-800 dark:text-amber-300'
                  : 'surface-soft hover:border-[#0F766E]'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>
                Xúc tác bột sắt (Fe): {catalystFe ? 'ĐANG BẬT (Nhanh x3)' : 'ĐANG TẮT'}
              </span>
            </button>
          </div>
        </div>
      }
    >
      <svg
        viewBox="0 0 640 320"
        className="w-full h-auto max-h-[360px]"
        role="img"
        aria-label="Mô phỏng xi-lanh piston cân bằng Le Chatelier tổng hợp NH3"
      >
        {/* LEFT: Interactive Piston Cylinder */}
        <g>
          {/* Cylinder Wall */}
          <path
            d="M 70 46 L 70 278 L 280 278 L 280 46"
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.5}
            strokeWidth="4"
            strokeLinejoin="round"
          />

          {/* Gas Chamber Fill */}
          <rect
            x="72"
            y={pistonY + 14}
            width="206"
            height={276 - (pistonY + 14)}
            fill={tempC > 500 ? '#F43F5E' : '#0F766E'}
            fillOpacity={0.12}
          />

          {/* Piston Rod & Head */}
          <rect x="167" y="14" width="16" height={pistonY - 14} fill="#64748B" />
          <rect
            x="72"
            y={pistonY}
            width="206"
            height="16"
            rx="4"
            fill="#475569"
          />
          <text
            x="175"
            y={pistonY + 12}
            textAnchor="middle"
            className="fill-white font-mono text-[10px] font-bold"
          >
            PISTON · {pressAtm} atm
          </text>

          {/* Fe Catalyst Grid at Bottom */}
          {catalystFe && (
            <g>
              <rect
                x="78"
                y="264"
                width="194"
                height="10"
                rx="3"
                fill="#D97706"
                fillOpacity={0.8}
              />
              <text
                x="175"
                y="272"
                textAnchor="middle"
                className="fill-white font-mono text-[9px] font-bold"
              >
                Lớp xúc tác Fe
              </text>
            </g>
          )}

          {/* Gas Molecules (NH3 teal, N2/H2 slate/sky) */}
          {Array.from({ length: nh3Count }).map((_, idx) => {
            const cols = 4;
            const col = idx % cols;
            const row = Math.floor(idx / cols);
            const availH = Math.max(40, 248 - (pistonY + 26));
            const x = 96 + col * 48 + (row % 2) * 10;
            const y = pistonY + 28 + ((row * 26) % availH);
            return (
              <g key={`nh3-${idx}`}>
                <circle cx={x} cy={y} r="9" fill="#0F766E" />
                <text
                  x={x}
                  y={y + 3}
                  textAnchor="middle"
                  className="fill-white font-mono text-[8px] font-bold"
                >
                  NH₃
                </text>
              </g>
            );
          })}

          {Array.from({ length: reactantCount }).map((_, idx) => {
            const availH = Math.max(40, 248 - (pistonY + 26));
            const x = 108 + ((idx * 41) % 150);
            const y = pistonY + 34 + ((idx * 31) % availH);
            const isN2 = idx % 3 === 0;
            return (
              <g key={`r-${idx}`}>
                <circle
                  cx={x}
                  cy={y}
                  r={isN2 ? 7 : 5}
                  fill={isN2 ? '#0284C7' : '#94A3B8'}
                />
              </g>
            );
          })}

          {/* Heater / Cooler Base */}
          <rect
            x="90"
            y="286"
            width="170"
            height="22"
            rx="8"
            fill={tempC > 500 ? '#E11D48' : tempC < 400 ? '#0284C7' : '#D97706'}
            fillOpacity={0.2}
          />
          <text
            x="175"
            y="301"
            textAnchor="middle"
            className="fill-slate-800 dark:fill-slate-100 font-mono text-[11px] font-bold"
          >
            Nhiệt độ: {tempC}°C
          </text>
        </g>

        {/* RIGHT: Equilibrium Approach Curve (%NH3 vs time) */}
        <g>
          <text
            x="335"
            y="36"
            className="fill-slate-700 dark:fill-slate-200 text-[12px] font-bold"
          >
            Đường cong đạt cân bằng (% NH₃ theo thời gian)
          </text>
          <line x1="335" y1="54" x2="335" y2="262" stroke="currentColor" strokeOpacity={0.5} strokeWidth="1.5" />
          <line x1="335" y1="262" x2="612" y2="262" stroke="currentColor" strokeOpacity={0.5} strokeWidth="1.5" />

          {/* Equilibrium dashed ceiling */}
          {(() => {
            const targetY = 262 - (yieldPct / 100) * 195;
            const fastPath = `M 335 262 Q 368 ${targetY} 415 ${targetY} L 605 ${targetY}`;
            const slowPath = `M 335 262 Q 435 ${targetY + 12} 540 ${targetY} L 605 ${targetY}`;
            return (
              <>
                <line
                  x1="335"
                  y1={targetY}
                  x2="608"
                  y2={targetY}
                  stroke="#0F766E"
                  strokeOpacity={0.45}
                  strokeDasharray="5 5"
                />
                <text
                  x="608"
                  y={targetY - 7}
                  textAnchor="end"
                  className="fill-[#0F766E] dark:fill-teal-300 font-mono text-[11px] font-bold"
                >
                  Cân bằng: {yieldPct}% NH₃
                </text>

                {/* Without Catalyst reference */}
                <path
                  d={slowPath}
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth={catalystFe ? 2 : 3.5}
                  strokeDasharray={catalystFe ? '5 4' : undefined}
                />
                {/* With Fe Catalyst */}
                <path
                  d={fastPath}
                  fill="none"
                  stroke={catalystFe ? '#0F766E' : '#CBD5E1'}
                  strokeWidth={catalystFe ? 3.5 : 1.5}
                  strokeOpacity={catalystFe ? 1 : 0.45}
                />
              </>
            );
          })()}

          {/* Legend */}
          <g className="text-[10px] font-mono">
            <rect x="342" y="276" width="12" height="4" fill="#0F766E" />
            <text x="360" y="281" className="fill-slate-700 dark:fill-slate-300">
              Có xúc tác Fe (đạt CB nhanh)
            </text>
            <rect x="342" y="294" width="12" height="4" fill="#94A3B8" />
            <text x="360" y="299" className="fill-slate-700 dark:fill-slate-300">
              Không xúc tác (đạt CB chậm, cùng % NH₃)
            </text>
          </g>
        </g>
      </svg>
    </SimulatorPlayer>
  );
};
