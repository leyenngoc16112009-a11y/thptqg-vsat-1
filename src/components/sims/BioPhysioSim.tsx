import React, { useEffect, useState } from 'react';
import { SimulatorPlayer } from '../SimulatorPlayer';

interface BioPhysioSimProps {
  onOpenFormulaHint: (q: string) => void;
}

const SYNAPSE_STEPS = [
  {
    label: 'Giai đoạn 1: Điện thế nghỉ (−70 mV)',
    desc: 'Mặt trong màng tế bào tích điện âm (−70 mV) so với mặt ngoài do nồng độ K⁺ trong cao, Na⁺ ngoài cao và bơm Na⁺/K⁺-ATPase duy trì chênh lệch ion.',
    mv: -70,
    xPct: 0.12,
  },
  {
    label: 'Giai đoạn 2: Khử cực (+30 mV) — Kênh Na⁺ mở, Na⁺ ồ ạt VÀO',
    desc: 'Khi kích thích đạt ngưỡng (−55 mV), kênh Na⁺ mở rộng cho Na⁺ đi từ ngoài VÀO trong màng, đảo điện thế từ −70 mV vọt lên +30 mV. Xung tới chùy synapse mở kênh Ca²⁺ làm vỡ bóng chất dẫn truyền thần kinh.',
    mv: 30,
    xPct: 0.36,
  },
  {
    label: 'Giai đoạn 3: Tái phân cực (−70 mV) — Kênh K⁺ mở, K⁺ đi RA',
    desc: 'Kênh Na⁺ đóng lại, kênh K⁺ mở ra cho ion K⁺ khuếch tán từ trong RA ngoài màng, kéo điện thế màng nhanh chóng trở về âm. Chất dẫn truyền gắn thụ thể màng sau truyền xung 1 CHIỀU.',
    mv: -68,
    xPct: 0.62,
  },
  {
    label: 'Giai đoạn 4: Tăng phân cực (−80 mV) & Hồi phục bơm Na⁺/K⁺',
    desc: 'Kênh K⁺ đóng chậm gây tăng phân cực nhẹ (~−80 mV, thời kỳ trơ), sau đó bơm Na⁺/K⁺-ATPase (tiêu tốn ATP) thiết lập lại điện thế nghỉ −70 mV. Enzyme phân giải chất dẫn truyền ở khe synapse.',
    mv: -80,
    xPct: 0.84,
  },
];

const NEPHRON_STEPS = [
  {
    label: 'Bước 1: Lọc tại Cầu thận & Nang Bowman (~180 L dịch lọc/ngày)',
    desc: 'Áp suất máu đẩy nước, Glucose, amino acid, ion và ure qua màng lọc cầu thận tạo nước tiểu đầu. Tế bào máu và protein kích thước lớn KHÔNG lọt qua màng lọc.',
  },
  {
    label: 'Bước 2: Tái hấp thu bắt buộc tại Ống lượn gần',
    desc: 'Tái hấp thu 100% Glucose và Amino acid (nếu người khỏe mạnh), cùng ~65% nước và Na⁺ trở lại máu mao mạch quanh ống.',
  },
  {
    label: 'Bước 3: Cô đặc dịch lọc tại Quai Henle',
    desc: 'Nhánh xuống cho nước đi ra, nhánh lên bơm tích cực Na⁺/Cl⁻ ra dịch kẽ tủy thận tạo áp suất thẩm thấu cao làm cô đặc dần nước tiểu.',
  },
  {
    label: 'Bước 4: Điều hòa tái hấp thu nước nhờ Hormone ADH (Ống lượn xa & Ống góp)',
    desc: 'Khi cơ thể thiếu nước, tuyến yên tiết nhiều ADH làm tăng tính thấm của ống góp với nước → nước tiểu ít và đậm đặc. Thiếu ADH gây tiểu nhiều, loãng.',
  },
];

export const BioPhysioSim: React.FC<BioPhysioSimProps> = ({
  onOpenFormulaHint,
}) => {
  const [subMode, setSubMode] = useState<'synapse' | 'nephron'>('synapse');
  const [step, setStep] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [highAdh, setHighAdh] = useState(true);

  const steps = subMode === 'synapse' ? SYNAPSE_STEPS : NEPHRON_STEPS;

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setStep((s) => (s + 1) % steps.length);
    }, 2400);
    return () => window.clearInterval(id);
  }, [isPlaying, steps.length]);

  const synCurrent = SYNAPSE_STEPS[step] ?? SYNAPSE_STEPS[0];
  const urineVol = highAdh ? '1,2 – 1,5 L/ngày (Đặc)' : '3,5 – 5,0 L/ngày (Loãng)';

  // Action potential polyline points in SVG (x: 65..595, y: 185..305)
  const apCurve =
    'M 65 276 L 145 276 Q 178 276 196 258 L 240 176 L 285 276 Q 312 296 346 284 L 440 276 L 595 276';
  const dotPositions = [
    { x: 112, y: 276 },
    { x: 240, y: 176 },
    { x: 280, y: 266 },
    { x: 325, y: 290 },
  ];
  const curDot = dotPositions[step] ?? dotPositions[0];

  return (
    <SimulatorPlayer
      subject="Sinh học"
      title={
        subMode === 'synapse'
          ? 'Synapse Hóa học & Đồ thị Điện thế hoạt động'
          : 'Đơn vị thận Nephron & Cơ chế lọc tạo Nước tiểu'
      }
      equation={
        subMode === 'synapse'
          ? 'Nghỉ (−70 mV) → Khử cực Na⁺ vào (+30 mV) → Tái phân cực K⁺ ra'
          : '180 L dịch lọc cầu thận → Tái hấp thu ~99% → ~1,5 L nước tiểu'
      }
      stepIndex={step}
      totalSteps={steps.length}
      stepLabel={steps[step].label}
      stepDescription={steps[step].desc}
      isPlaying={isPlaying}
      onTogglePlay={() => setIsPlaying((p) => !p)}
      onStepForward={() => setStep((s) => (s + 1) % steps.length)}
      onStepBack={() =>
        setStep((s) => (s - 1 + steps.length) % steps.length)
      }
      onReset={() => {
        setIsPlaying(false);
        setStep(0);
      }}
      formulaHintQuery="Nephron"
      onOpenFormulaHint={onOpenFormulaHint}
      metrics={
        subMode === 'synapse'
          ? [
              {
                label: 'Điện thế màng hiện tại',
                value: `${synCurrent.mv > 0 ? '+' : ''}${synCurrent.mv} mV`,
                tone: synCurrent.mv > 0 ? 'rose' : 'teal',
              },
              {
                label: 'Kênh ion đang mở',
                value:
                  step === 1
                    ? 'Kênh Na⁺ (Na⁺ vào)'
                    : step === 2
                      ? 'Kênh K⁺ (K⁺ ra)'
                      : 'Bơm Na⁺/K⁺-ATPase',
                tone: 'amber',
              },
              { label: 'Chiều truyền qua Synapse', value: '1 chiều (Trước → Sau)', tone: 'teal' },
              { label: 'Ngưỡng kích thích', value: '−55 mV', tone: 'default' },
            ]
          : [
              { label: 'Dịch lọc cầu thận (GFR)', value: '~180 L/ngày', tone: 'teal' },
              { label: 'Glucose tái hấp thu', value: '100% (Ống lượn gần)', tone: 'teal' },
              { label: 'Hormone ADH', value: highAdh ? 'Mức CAO (Tăng thấm H₂O)' : 'Mức THẤP (Giảm thấm)', tone: highAdh ? 'amber' : 'rose' },
              { label: 'Lượng nước tiểu chính thức', value: urineVol, tone: 'default' },
            ]
      }
      examTrap={
        subMode === 'synapse'
          ? 'Bẫy chiều ion & Synapse: Khử cực là Na⁺ đi VÀO trong tế bào, còn Tái phân cực là K⁺ đi RA ngoài màng (rất dễ nhầm ngược!). Xung thần kinh trên 1 sợi thần kinh có thể lan truyền 2 chiều, nhưng khi qua SYNAPSE HÓA HỌC thì CHỈ truyền 1 CHIỀU (vì chỉ màng trước có túi chất dẫn truyền và chỉ màng sau có thụ thể).'
          : 'Bẫy sinh lý thận: Nước tiểu đầu (dịch lọc cầu thận) có thành phần gần giống huyết tương NHƯNG KHÔNG chứa protein phân tử lớn và tế bào máu! Nếu xét nghiệm nước tiểu có Glucose là dấu hiệu vượt ngưỡng tái hấp thu (đái tháo đường) tại ống lượn gần.'
      }
      controls={
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold">Chọn cơ quan sinh lý</div>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl surface-soft border">
              <button
                type="button"
                onClick={() => {
                  setSubMode('synapse');
                  setStep(1);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  subMode === 'synapse'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                Synapse &amp; Điện thế
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubMode('nephron');
                  setStep(0);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  subMode === 'nephron'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                Nephron Thận
              </button>
            </div>
          </div>

          {subMode === 'synapse' ? (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold">Chuyển nhanh pha điện thế hoạt động</div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  '1. Nghỉ (−70mV)',
                  '2. Khử cực (+30mV)',
                  '3. Tái phân cực',
                  '4. Tăng phân cực',
                ].map((lbl, i) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setStep(i);
                    }}
                    className={`px-2.5 py-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                      step === i
                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                        : 'surface-soft hover:border-[#0F766E]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold">Điều hòa Hormone ADH (Chống bài niệu)</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setHighAdh(true);
                      setStep(3);
                    }}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                      highAdh
                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                        : 'surface-soft hover:border-[#0F766E]'
                    }`}
                  >
                    ADH Cao (Thiếu nước)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHighAdh(false);
                      setStep(3);
                    }}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                      !highAdh
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'surface-soft hover:border-[#0F766E]'
                    }`}
                  >
                    ADH Thấp (Dư nước)
                  </button>
                </div>
              </div>
              <div className="p-3 rounded-xl surface-soft border text-xs text-slate-600 dark:text-slate-300">
                {highAdh
                  ? 'ADH cao mở nhiều kênh nước Aquaporin tại ống góp → tái hấp thu mạnh H₂O vào máu, nước tiểu cô đặc (~1,3 L/ngày).'
                  : 'ADH thấp giảm tính thấm nước ở ống góp → nước thải ra ngoài nhiều, nước tiểu loãng.'}
              </div>
            </div>
          )}
        </div>
      }
    >
      {subMode === 'synapse' ? (
        <svg
          viewBox="0 0 640 330"
          className="w-full h-auto max-h-[360px]"
          role="img"
          aria-label="Mô phỏng Synapse hóa học và Đồ thị điện thế hoạt động"
        >
          {/* TOP HALF: Chemical Synapse */}
          <g>
            <text x="20" y="22" className="fill-[#0F766E] dark:fill-teal-300 font-mono text-[11px] font-bold">
              SYNAPSE HÓA HỌC (Truyền xung 1 chiều: Màng trước → Khe → Màng sau)
            </text>
            {/* Presynaptic Knob */}
            <path
              d="M 40 52 L 220 52 Q 280 52 280 86 Q 280 120 220 120 L 40 120 Z"
              fill="#0F766E"
              fillOpacity={0.14}
              stroke="#0F766E"
              strokeWidth="2"
            />
            <text x="118" y="72" textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 text-[11px] font-bold">
              Chùy Synapse (Màng trước)
            </text>
            <text x="118" y="90" textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 font-mono text-[10px]">
              {step >= 1 ? 'Ca²⁺ vào → Vỡ bóng ACh' : 'Bóng chứa chất dẫn truyền'}
            </text>

            {/* Vesicles */}
            <circle cx="235" cy="74" r="10" fill="#D97706" fillOpacity={0.8} />
            <circle cx="242" cy="100" r="10" fill="#D97706" fillOpacity={0.8} />

            {/* Synaptic Cleft & Neurotransmitters */}
            <text x="322" y="44" textAnchor="middle" className="fill-slate-500 font-mono text-[10px]">
              Khe synapse
            </text>
            {step >= 1 && (
              <g fill="#D97706">
                <circle cx={step >= 2 ? 344 : 302} cy="72" r="4" />
                <circle cx={step >= 2 ? 348 : 310} cy="86" r="4" />
                <circle cx={step >= 2 ? 344 : 304} cy="100" r="4" />
              </g>
            )}

            {/* Postsynaptic Membrane */}
            <path
              d="M 600 52 L 385 52 Q 355 52 355 86 Q 355 120 385 120 L 600 120 Z"
              fill="#0284C7"
              fillOpacity={0.14}
              stroke="#0284C7"
              strokeWidth="2"
            />
            {/* Receptors */}
            <rect x="349" y="66" width="12" height="12" rx="3" fill="#0F766E" />
            <rect x="349" y="94" width="12" height="12" rx="3" fill="#0F766E" />
            <text x="482" y="78" textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 text-[11px] font-bold">
              Màng sau Synapse (Có thụ thể)
            </text>
            <text x="482" y="98" textAnchor="middle" className="fill-sky-700 dark:fill-sky-300 font-mono text-[10px] font-bold">
              {step >= 2 ? 'Mở kênh Na⁺ → Phát điện thế hoạt động ►' : 'Chờ chất dẫn truyền gắn thụ thể'}
            </text>
          </g>

          {/* BOTTOM HALF: Action Potential Graph */}
          <g>
            <text x="20" y="154" className="fill-slate-700 dark:fill-slate-200 font-mono text-[11px] font-bold">
              ĐỒ THỊ ĐIỆN THẾ HOẠT ĐỘNG (mV theo thời gian ms)
            </text>

            {/* Reference Horizontal Lines */}
            <line x1="65" y1="176" x2="595" y2="176" stroke="#E11D48" strokeOpacity={0.28} strokeDasharray="4 4" />
            <text x="58" y="180" textAnchor="end" className="fill-[#E11D48] dark:fill-rose-400 font-mono text-[10px] font-bold">
              +30
            </text>

            <line x1="65" y1="258" x2="595" y2="258" stroke="#D97706" strokeOpacity={0.4} strokeDasharray="4 4" />
            <text x="58" y="262" textAnchor="end" className="fill-amber-700 dark:fill-amber-300 font-mono text-[10px] font-bold">
              −55
            </text>
            <text x="592" y="253" textAnchor="end" className="fill-amber-700 dark:fill-amber-300 font-mono text-[9px]">
              Ngưỡng (−55 mV)
            </text>

            <line x1="65" y1="276" x2="595" y2="276" stroke="currentColor" strokeOpacity={0.25} />
            <text x="58" y="280" textAnchor="end" className="fill-slate-500 font-mono text-[10px]">
              −70
            </text>

            {/* Axes */}
            <line x1="65" y1="164" x2="65" y2="306" stroke="currentColor" strokeOpacity={0.5} strokeWidth="1.5" />
            <line x1="65" y1="306" x2="595" y2="306" stroke="currentColor" strokeOpacity={0.5} strokeWidth="1.5" />

            {/* Action Potential Curve */}
            <path d={apCurve} fill="none" stroke="#0F766E" strokeWidth="3.2" />

            {/* Phase Annotations */}
            <text x="195" y="216" textAnchor="end" className="fill-[#E11D48] dark:fill-rose-400 font-mono text-[10px] font-bold">
              Khử cực (Na⁺ vào)
            </text>
            <text x="290" y="216" className="fill-sky-700 dark:fill-sky-300 font-mono text-[10px] font-bold">
              Tái phân cực (K⁺ ra)
            </text>
            <text x="345" y="302" className="fill-slate-500 font-mono text-[9px]">
              Tăng phân cực (−80 mV)
            </text>

            {/* Live Marker Dot */}
            <circle
              cx={curDot.x}
              cy={curDot.y}
              r="7.5"
              fill="#FFFFFF"
              stroke={step === 1 ? '#E11D48' : '#0F766E'}
              strokeWidth="3.5"
            />
          </g>
        </svg>
      ) : (
        <svg
          viewBox="0 0 640 330"
          className="w-full h-auto max-h-[360px]"
          role="img"
          aria-label="Sơ đồ đơn vị thận Nephron và quá trình lọc tạo nước tiểu"
        >
          {/* 1. Glomerulus & Bowman's Capsule */}
          <g>
            <circle
              cx="96"
              cy="108"
              r="42"
              fill="#E11D48"
              fillOpacity={step === 0 ? 0.24 : 0.1}
              stroke="#E11D48"
              strokeWidth={step === 0 ? 3 : 2}
            />
            <circle cx="96" cy="108" r="22" fill="#E11D48" fillOpacity={0.55} />
            <text x="96" y="54" textAnchor="middle" className="fill-[#E11D48] dark:fill-rose-400 font-mono text-[11px] font-bold">
              1. Cầu thận &amp; Bowman
            </text>
            <text x="96" y="168" textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 font-mono text-[10px]">
              Lọc ~180 L/ngày
            </text>
            <text x="96" y="182" textAnchor="middle" className="fill-slate-500 font-mono text-[9px]">
              Giữ lại Protein &amp; Hồng cầu
            </text>
          </g>

          {/* Tubular Path: PCT -> Loop of Henle -> DCT -> Collecting Duct */}
          <path
            d="M 138 108 L 245 108 Q 270 108 270 135 L 270 258 Q 270 286 305 286 Q 340 286 340 258 L 340 128 Q 340 108 370 108 L 495 108 Q 525 108 525 138 L 525 288"
            fill="none"
            stroke="#0F766E"
            strokeOpacity={0.28}
            strokeWidth="22"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M 138 108 L 245 108 Q 270 108 270 135 L 270 258 Q 270 286 305 286 Q 340 286 340 258 L 340 128 Q 340 108 370 108 L 495 108 Q 525 108 525 138 L 525 288"
            fill="none"
            stroke="#0F766E"
            strokeWidth="4"
            className={isPlaying ? 'animate-dash-flow' : ''}
          />

          {/* 2. Proximal Tubule Box */}
          <rect
            x="160"
            y="36"
            width="136"
            height="48"
            rx="10"
            fill="#0F766E"
            fillOpacity={step === 1 ? 0.22 : 0.08}
            stroke="#0F766E"
            strokeWidth={step === 1 ? 2.5 : 1.2}
          />
          <text x="228" y="56" textAnchor="middle" className="fill-[#0F766E] dark:fill-teal-300 font-mono text-[10px] font-bold">
            2. Ống lượn gần
          </text>
          <text x="228" y="72" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px]">
            Tái hấp thu 100% Glucose
          </text>

          {/* 3. Loop of Henle */}
          <rect
            x="230"
            y="296"
            width="150"
            height="28"
            rx="8"
            fill="#0284C7"
            fillOpacity={step === 2 ? 0.24 : 0.1}
            stroke="#0284C7"
            strokeWidth={step === 2 ? 2 : 1}
          />
          <text x="305" y="314" textAnchor="middle" className="fill-sky-700 dark:fill-sky-300 font-mono text-[10px] font-bold">
            3. Quai Henle (Cô đặc H₂O/Na⁺)
          </text>

          {/* 4. Distal Tubule & Collecting Duct (ADH Control) */}
          <rect
            x="388"
            y="36"
            width="192"
            height="50"
            rx="10"
            fill="#D97706"
            fillOpacity={step === 3 ? 0.22 : 0.08}
            stroke="#D97706"
            strokeWidth={step === 3 ? 2.5 : 1.2}
          />
          <text x="484" y="56" textAnchor="middle" className="fill-amber-800 dark:fill-amber-300 font-mono text-[10px] font-bold">
            4. Ống lượn xa &amp; Ống góp
          </text>
          <text x="484" y="73" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[10px]">
            {highAdh ? 'ADH Cao → Hấp thu H₂O mạnh' : 'ADH Thấp → Thải nhiều H₂O'}
          </text>

          {/* H2O arrows out of Collecting Duct when ADH is high */}
          {highAdh && (
            <g className="fill-sky-600 dark:fill-sky-400 font-mono text-[10px] font-bold">
              <text x="546" y="176">──► H₂O về máu</text>
              <text x="546" y="210">──► H₂O về máu</text>
              <text x="546" y="244">──► H₂O về máu</text>
            </g>
          )}

          {/* Output Urine label */}
          <text x="525" y="314" textAnchor="middle" className="fill-[#0F766E] dark:fill-teal-300 font-mono text-[11px] font-bold">
            Nước tiểu: {highAdh ? '~1,5 L/ngày' : '~4 L/ngày'}
          </text>
        </svg>
      )}
    </SimulatorPlayer>
  );
};
