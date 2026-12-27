import React, { useEffect, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { SimulatorPlayer } from '../SimulatorPlayer';

interface ChemElectroSimProps {
  onOpenFormulaHint: (q: string) => void;
}

const DANIELL_STEPS = [
  {
    label: 'Giai đoạn 1: Trạng thái chuẩn bị mạch hở',
    desc: 'Thanh Zn nhúng trong ZnSO₄ 1M (E° = −0,76V) và thanh Cu nhúng trong CuSO₄ 1M (E° = +0,34V). Nối cầu muối KCl để sẵn sàng khép kín mạch ion.',
  },
  {
    label: 'Giai đoạn 2: Oxi hóa tại Anode (−) Zn',
    desc: 'Vì E°(Zn²⁺/Zn) < E°(Cu²⁺/Cu), thanh Zn đóng vai trò cực ÂM (Anode) bị oxi hóa: Zn → Zn²⁺ + 2e. Thanh Zn tan dần và giảm khối lượng.',
  },
  {
    label: 'Giai đoạn 3: Dòng electron & Khử tại Cathode (+) Cu',
    desc: 'Electron chạy qua dây dẫn ngoài từ Zn (−) sang Cu (+). Tại Cathode (+), ion Cu²⁺ nhận 2e kết tủa Cu đỏ bám lên thanh đồng: Cu²⁺ + 2e → Cu↓.',
  },
  {
    label: 'Giai đoạn 4: Trung hòa điện tích qua Cầu muối KCl',
    desc: 'Để pin hoạt động liên tục (E°pin = 1,10 V), ion Cl⁻ (anion) chạy sang cốc Zn trung hòa Zn²⁺ dư; ion K⁺ (cation) chạy sang cốc Cu bù đắp Cu²⁺ đã giảm.',
  },
];

const ELECTROLYSIS_STEPS = [
  {
    label: 'Giai đoạn 1: Đảo dấu điện cực bằng nguồn điện 1 chiều',
    desc: 'Nguồn điện ngoài ép dòng electron chạy vào cực ÂM (Cathode −) và rút electron ra khỏi cực DƯƠNG (Anode +). Dấu điện cực ĐẢO NGƯỢC so với Pin Galvani!',
  },
  {
    label: 'Giai đoạn 2: Khử Cu²⁺ tại Cathode (−)',
    desc: 'Ion Cu²⁺ chạy về Cathode (−) nhận electron: Cu²⁺ + 2e → Cu↓ (lớp đồng màu đỏ cam bám dày lên điện cực âm).',
  },
  {
    label: 'Giai đoạn 3: Oxi hóa H₂O tại Anode (+) trơ',
    desc: 'Ion SO₄²⁻ KHÔNG bị điện phân; nước bị oxi hóa tại Anode (+): 2H₂O → O₂↑ + 4H⁺ + 4e. Khí O₂ sủi bọt và dung dịch sinh H₂SO₄ làm pH giảm.',
  },
  {
    label: 'Giai đoạn 4: Dung dịch nhạt màu xanh & Tính toán Faraday',
    desc: 'Nồng độ Cu²⁺ giảm nên dung dịch CuSO₄ nhạt dần màu xanh lam. Khối lượng Cu bám tính bằng công thức Faraday: m = (64·I·t) / (2·96500).',
  },
];

export const ChemElectroSim: React.FC<ChemElectroSimProps> = ({
  onOpenFormulaHint,
}) => {
  const [mode, setMode] = useState<'daniell' | 'electrolysis'>('daniell');
  const [step, setStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentA, setCurrentA] = useState(5);
  const [timeSec, setTimeSec] = useState(1930);

  const steps = mode === 'daniell' ? DANIELL_STEPS : ELECTROLYSIS_STEPS;

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setStep((prev) => (prev + 1) % steps.length);
    }, 2400);
    return () => window.clearInterval(id);
  }, [isPlaying, steps.length]);

  const progress = step / (steps.length - 1);
  const nElectron = (currentA * timeSec) / 96500;
  const mCu = (nElectron / 2) * 64;
  const vO2 = (nElectron / 4) * 24.79; // đkc 25°C, 1 bar
  const phDrop = Math.max(1.2, 5.4 - progress * 3.8);

  const isDaniell = mode === 'daniell';
  const activeFlow = isPlaying || step >= 1;

  return (
    <SimulatorPlayer
      subject="Hóa học"
      title={
        isDaniell
          ? 'Pin điện hóa Daniell (Zn – Cu)'
          : 'Bình điện phân dung dịch CuSO₄ (Điện cực trơ)'
      }
      equation={
        isDaniell
          ? 'Zn + Cu²⁺ → Zn²⁺ + Cu (E°pin = +1,10 V)'
          : '2CuSO₄ + 2H₂O —đpdd→ 2Cu↓ + O₂↑ + 2H₂SO₄'
      }
      stepIndex={step}
      totalSteps={steps.length}
      stepLabel={steps[step].label}
      stepDescription={steps[step].desc}
      isPlaying={isPlaying}
      onTogglePlay={() => setIsPlaying((p) => !p)}
      onStepForward={() => setStep((s) => (s + 1) % steps.length)}
      onStepBack={() => setStep((s) => (s - 1 + steps.length) % steps.length)}
      onReset={() => {
        setIsPlaying(false);
        setStep(0);
      }}
      formulaHintQuery={isDaniell ? 'Pin điện hóa' : 'Faraday'}
      onOpenFormulaHint={onOpenFormulaHint}
      metrics={
        isDaniell
          ? [
              { label: 'Sức điện động E°pin', value: '+1,10 V', tone: 'teal' },
              { label: 'Dấu điện cực', value: 'Anode (−) · Cathode (+)', tone: 'amber' },
              { label: 'Chiều dòng e⁻', value: 'Zn (−) → Cu (+)', tone: 'teal' },
              { label: 'Ion cầu muối KCl', value: 'Cl⁻→Zn · K⁺→Cu', tone: 'default' },
            ]
          : [
              { label: 'Số mol e⁻ (It/F)', value: `${nElectron.toFixed(3)} mol`, tone: 'teal' },
              { label: 'Dấu điện cực', value: 'Anode (+) · Cathode (−)', tone: 'rose' },
              { label: 'Khối lượng Cu bám', value: `${mCu.toFixed(2)} g`, tone: 'amber' },
              { label: 'Khí O₂ (đkc) · pH', value: `${vO2.toFixed(2)} L · pH ${phDrop.toFixed(1)}`, tone: 'default' },
            ]
      }
      examTrap={
        isDaniell
          ? 'Quy tắc bất biến An-Ox / Red-Cat đúng cho CẢ pin lẫn bình điện phân, nhưng DẤU ĐIỆN CỰC bị đảo ngược! Trong pin Galvani: Anode là cực ÂM (−), Cathode là cực DƯƠNG (+). Rút cầu muối KCl làm E°pin tụt ngay về 0 V.'
          : 'Trong bình điện phân, Anode là cực DƯƠNG (+) và Cathode là cực ÂM (−). Ion SO₄²⁻ không bị điện phân nên H₂O bị oxi hóa tạo H⁺ (pH giảm dần). Quên đổi thời gian t ra GIÂY là lỗi sai phổ biến nhất khi dùng m = AIt/(nF).'
      }
      controls={
        <div className="space-y-4">
          {/* Polarity Flip Toggle */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Nút gạt đảo chế độ &amp; đảo dấu điện cực
            </div>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl surface-soft border">
              <button
                type="button"
                onClick={() => {
                  setMode('daniell');
                  setStep(0);
                  setIsPlaying(false);
                }}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  isDaniell
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                Pin Daniell Zn–Cu
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('electrolysis');
                  setStep(0);
                  setIsPlaying(false);
                }}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  !isDaniell
                    ? 'bg-[#E11D48] text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                Điện phân CuSO₄
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setMode((m) => (m === 'daniell' ? 'electrolysis' : 'daniell'));
                setStep(1);
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl surface-soft border hover:border-[#0F766E] text-xs font-semibold transition-colors cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400" />
              <span>
                Đảo dấu điện cực ngay ({isDaniell ? 'Anode − → Anode +' : 'Anode + → Anode −'})
              </span>
            </button>
          </div>

          {/* Faraday Sliders for Electrolysis */}
          {!isDaniell && (
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="block space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-medium">Cường độ dòng điện (I)</span>
                  <span className="font-mono font-bold tabular-nums text-[#0F766E] dark:text-teal-300">
                    {currentA.toFixed(1)} A
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={15}
                  step={0.5}
                  value={currentA}
                  onChange={(e) => setCurrentA(Number(e.target.value))}
                  className="w-full accent-[#0F766E]"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-medium">Thời gian điện phân (t)</span>
                  <span className="font-mono font-bold tabular-nums text-[#0F766E] dark:text-teal-300">
                    {timeSec} giây ({(timeSec / 60).toFixed(1)} phút)
                  </span>
                </div>
                <input
                  type="range"
                  min={386}
                  max={7720}
                  step={193}
                  value={timeSec}
                  onChange={(e) => setTimeSec(Number(e.target.value))}
                  className="w-full accent-[#0F766E]"
                />
              </label>
            </div>
          )}

          {/* Polarity Comparison Table */}
          <div className="rounded-xl surface-soft border p-3 text-xs space-y-1.5">
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              So sánh nhanh tại 2 điện cực:
            </div>
            <div className="flex justify-between font-mono text-[11px]">
              <span>Anode (Oxi hóa):</span>
              <span className="font-bold text-[#0F766E] dark:text-teal-300">
                {isDaniell ? 'Cực ÂM (−) · Zn tan' : 'Cực DƯƠNG (+) · O₂↑ + H⁺'}
              </span>
            </div>
            <div className="flex justify-between font-mono text-[11px]">
              <span>Cathode (Khử):</span>
              <span className="font-bold text-amber-700 dark:text-amber-300">
                {isDaniell ? 'Cực DƯƠNG (+) · Cu bám' : 'Cực ÂM (−) · Cu bám'}
              </span>
            </div>
          </div>
        </div>
      }
    >
      {/* Interactive SVG Diagram */}
      <svg
        viewBox="0 0 640 340"
        className="w-full h-auto max-h-[360px]"
        role="img"
        aria-label={
          isDaniell
            ? 'Sơ đồ hoạt động Pin điện hóa Daniell Zn-Cu'
            : 'Sơ đồ hoạt động Bình điện phân dung dịch CuSO4'
        }
      >
        {/* External Circuit Wire */}
        <path
          d="M 155 110 L 155 48 L 485 48 L 485 110"
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.28}
          strokeWidth={4}
          strokeLinejoin="round"
        />
        <path
          d={
            isDaniell
              ? 'M 155 110 L 155 48 L 485 48 L 485 110'
              : 'M 485 110 L 485 48 L 155 48 L 155 110'
          }
          fill="none"
          stroke={isDaniell ? '#0F766E' : '#E11D48'}
          strokeWidth={3}
          className={activeFlow ? 'animate-dash-flow' : ''}
        />

        {/* Voltmeter OR DC Power Supply at top center */}
        <rect
          x="255"
          y="22"
          width="130"
          height="52"
          rx="12"
          className="fill-white dark:fill-[#1B1F27] stroke-slate-300 dark:stroke-slate-600"
          strokeWidth="2"
        />
        <text
          x="320"
          y="44"
          textAnchor="middle"
          className="fill-slate-500 dark:fill-slate-400 text-[11px] font-semibold"
        >
          {isDaniell ? 'VÔN KẾ (E°pin)' : 'NGUỒN ĐIỆN DC'}
        </text>
        <text
          x="320"
          y="64"
          textAnchor="middle"
          className={`font-mono font-bold text-[14px] ${
            isDaniell
              ? 'fill-[#0F766E] dark:fill-teal-300'
              : 'fill-[#E11D48] dark:fill-rose-400'
          }`}
        >
          {isDaniell ? '+1,10 V' : `I = ${currentA.toFixed(1)} A`}
        </text>

        {/* Electron Direction Label */}
        <text
          x="212"
          y="36"
          textAnchor="middle"
          className="fill-slate-700 dark:fill-slate-200 font-mono text-[11px] font-bold"
        >
          {isDaniell ? 'e⁻ ──►' : '◄── e⁻'}
        </text>
        <text
          x="428"
          y="36"
          textAnchor="middle"
          className="fill-slate-700 dark:fill-slate-200 font-mono text-[11px] font-bold"
        >
          {isDaniell ? 'e⁻ ──►' : '◄── e⁻'}
        </text>

        {isDaniell ? (
          <>
            {/* Left Beaker: ZnSO4 */}
            <rect
              x="70"
              y="140"
              width="175"
              height="165"
              rx="14"
              fill="#94A3B8"
              fillOpacity={0.14}
              stroke="currentColor"
              strokeOpacity={0.35}
              strokeWidth="2"
            />
            <rect
              x="74"
              y="185"
              width="167"
              height="116"
              rx="10"
              fill="#CBD5E1"
              fillOpacity={0.35}
            />
            {/* Zn Electrode (corrodes with step) */}
            <rect
              x={140 + progress * 4}
              y="110"
              width={30 - progress * 8}
              height="150"
              rx="4"
              fill="#64748B"
            />
            <text
              x="155"
              y="100"
              textAnchor="middle"
              className="fill-[#0F766E] dark:fill-teal-300 font-mono text-[12px] font-bold"
            >
              Anode (−) Zn
            </text>
            <text
              x="155"
              y="286"
              textAnchor="middle"
              className="fill-slate-700 dark:fill-slate-200 font-mono text-[11px] font-semibold"
            >
              Zn → Zn²⁺ + 2e (Tan)
            </text>

            {/* Right Beaker: CuSO4 */}
            <rect
              x="395"
              y="140"
              width="175"
              height="165"
              rx="14"
              fill="#0284C7"
              fillOpacity={0.14}
              stroke="currentColor"
              strokeOpacity={0.35}
              strokeWidth="2"
            />
            <rect
              x="399"
              y="185"
              width="167"
              height="116"
              rx="10"
              fill="#0EA5E9"
              fillOpacity={Math.max(0.18, 0.42 - progress * 0.18)}
            />
            {/* Cu Electrode (grows thicker with plating) */}
            <rect
              x={470 - progress * 5}
              y="110"
              width={30 + progress * 10}
              height="150"
              rx="4"
              fill="#D97706"
            />
            <text
              x="485"
              y="100"
              textAnchor="middle"
              className="fill-amber-700 dark:fill-amber-300 font-mono text-[12px] font-bold"
            >
              Cathode (+) Cu
            </text>
            <text
              x="485"
              y="286"
              textAnchor="middle"
              className="fill-slate-700 dark:fill-slate-200 font-mono text-[11px] font-semibold"
            >
              Cu²⁺ + 2e → Cu↓ (Bám)
            </text>

            {/* Salt Bridge */}
            <path
              d="M 215 225 L 215 152 Q 215 130 237 130 L 403 130 Q 425 130 425 152 L 425 225"
              fill="none"
              stroke="#0F766E"
              strokeOpacity={0.28}
              strokeWidth="24"
              strokeLinecap="round"
            />
            <text
              x="320"
              y="134"
              textAnchor="middle"
              className="fill-slate-800 dark:fill-slate-100 font-mono text-[11px] font-bold"
            >
              Cầu muối KCl
            </text>
            <text
              x="265"
              y="165"
              textAnchor="middle"
              className="fill-[#0F766E] dark:fill-teal-300 font-mono text-[11px] font-bold"
            >
              ◄ Cl⁻
            </text>
            <text
              x="375"
              y="165"
              textAnchor="middle"
              className="fill-amber-700 dark:fill-amber-300 font-mono text-[11px] font-bold"
            >
              K⁺ ►
            </text>
          </>
        ) : (
          <>
            {/* Single Electrolytic Tank: CuSO4 */}
            <rect
              x="85"
              y="138"
              width="470"
              height="172"
              rx="16"
              fill="#0284C7"
              fillOpacity={0.08}
              stroke="currentColor"
              strokeOpacity={0.35}
              strokeWidth="2"
            />
            <rect
              x="90"
              y="180"
              width="460"
              height="126"
              rx="12"
              fill="#0EA5E9"
              fillOpacity={Math.max(0.12, 0.45 - progress * 0.28)}
            />

            {/* Left: Cathode (-) gets Cu plated */}
            <rect
              x="140"
              y="110"
              width="30"
              height="152"
              rx="4"
              fill="#475569"
            />
            {step >= 1 && (
              <rect
                x={137 - progress * 4}
                y="180"
                width={36 + progress * 8}
                height="84"
                rx="4"
                fill="#D97706"
                fillOpacity={0.85}
              />
            )}
            <text
              x="155"
              y="100"
              textAnchor="middle"
              className="fill-amber-700 dark:fill-amber-300 font-mono text-[12px] font-bold"
            >
              Cathode (−) · Khử
            </text>
            <text
              x="185"
              y="292"
              textAnchor="middle"
              className="fill-slate-800 dark:fill-slate-100 font-mono text-[11px] font-semibold"
            >
              Cu²⁺ + 2e → Cu↓
            </text>

            {/* Right: Inert Graphite Anode (+) evolves O2 bubbles */}
            <rect
              x="470"
              y="110"
              width="30"
              height="152"
              rx="4"
              fill="#334155"
            />
            {step >= 2 && (
              <g fill="#E11D48" fillOpacity={0.75}>
                <circle cx="462" cy={240 - progress * 45} r="5" />
                <circle cx="508" cy={225 - progress * 35} r="4" />
                <circle cx="458" cy={205 - progress * 25} r="3.5" />
                <circle cx="510" cy={195 - progress * 15} r="5" />
              </g>
            )}
            <text
              x="485"
              y="100"
              textAnchor="middle"
              className="fill-[#E11D48] dark:fill-rose-400 font-mono text-[12px] font-bold"
            >
              Anode (+) Trơ · Oxi hóa
            </text>
            <text
              x="455"
              y="292"
              textAnchor="middle"
              className="fill-slate-800 dark:fill-slate-100 font-mono text-[11px] font-semibold"
            >
              2H₂O → O₂↑ + 4H⁺ + 4e
            </text>

            {/* Solution center ions */}
            <text
              x="320"
              y="214"
              textAnchor="middle"
              className="fill-slate-800 dark:fill-slate-100 font-mono text-[12px] font-bold"
            >
              Dung dịch CuSO₄ ({step >= 3 ? 'Nhạt màu · Sinh H₂SO₄' : 'Xanh lam'})
            </text>
            <text
              x="320"
              y="238"
              textAnchor="middle"
              className="fill-slate-700 dark:fill-slate-300 font-mono text-[11px]"
            >
              ◄ Cu²⁺ chạy về Cathode (−) · SO₄²⁻ không bị oxi hóa
            </text>
          </>
        )}
      </svg>
    </SimulatorPlayer>
  );
};
