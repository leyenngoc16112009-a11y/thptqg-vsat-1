import React, { useEffect, useState } from 'react';
import { SimulatorPlayer } from '../SimulatorPlayer';

interface MathBayesSimProps {
  onOpenFormulaHint: (q: string) => void;
}

const BAYES_STAGES = [
  {
    label: 'Bước 1: Phân chia quần thể gốc — Tiên nghiệm P(B) & P(B̄)',
    desc: 'Xét 10.000 người đi xét nghiệm. Nhánh trên là nhóm thực sự mắc bệnh P(B), nhánh dưới là nhóm khỏe mạnh P(B̄) = 1 − P(B).',
  },
  {
    label: 'Bước 2: Nhánh Dương tính thật (True Positive) = P(B)·P(+|B)',
    desc: 'Trong nhóm mắc bệnh B, bộ test phát hiện đúng với xác suất Độ nhạy P(+|B). Tích hai nhánh cho tỷ lệ người vừa bệnh vừa dương tính.',
  },
  {
    label: 'Bước 3: Nhánh Dương tính giả (False Positive) = P(B̄)·P(+|B̄)',
    desc: 'Trong nhóm khỏe mạnh B̄ đông đảo hơn nhiều, vẫn có tỷ lệ nhầm lẫn P(+|B̄) = 1 − Độ đặc hiệu. Vì nhóm B̄ quá lớn nên số ca dương tính giả thường rất đáng kể!',
  },
  {
    label: 'Bước 4: Áp dụng Công thức Bayes tính P(B|+)',
    desc: 'Lấy Dương tính thật chia cho TỔNG số ca Dương tính P(+) = P(B∩+) + P(B̄∩+). Đây là xác suất thực sự mắc bệnh khi cầm tờ xét nghiệm Dương tính!',
  },
];

export const MathBayesSim: React.FC<MathBayesSimProps> = ({
  onOpenFormulaHint,
}) => {
  const [step, setStep] = useState(3);
  const [isPlaying, setIsPlaying] = useState(false);
  const [prevPct, setPrevPct] = useState(1.0); // Prevalence P(B) %
  const [sensPct, setSensPct] = useState(98); // Sensitivity P(+|B) %
  const [specPct, setSpecPct] = useState(95); // Specificity P(-|B̄) %

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setStep((s) => (s + 1) % BAYES_STAGES.length);
    }, 2400);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const pB = prevPct / 100;
  const pNotB = 1 - pB;
  const pPosGivenB = sensPct / 100;
  const pNegGivenB = 1 - pPosGivenB;
  const pNegGivenNotB = specPct / 100;
  const pPosGivenNotB = 1 - pNegGivenNotB; // False positive rate

  const pTP = pB * pPosGivenB;
  const pFN = pB * pNegGivenB;
  const pFP = pNotB * pPosGivenNotB;
  const pTN = pNotB * pNegGivenNotB;

  const pPosTotal = pTP + pFP;
  const pBGivenPos = pPosTotal > 0 ? pTP / pPosTotal : 0;

  // Out of 10,000 people
  const tpCount = Math.round(pTP * 10000);
  const fpCount = Math.round(pFP * 10000);
  const totalPosCount = tpCount + fpCount;

  return (
    <SimulatorPlayer
      subject="Toán học"
      title="Cây Xác suất có điều kiện & Công thức Bayes (Xét nghiệm Y khoa)"
      equation="P(B|+) = [P(B)·P(+|B)] / [P(B)·P(+|B) + P(B̄)·P(+|B̄)]"
      stepIndex={step}
      totalSteps={BAYES_STAGES.length}
      stepLabel={BAYES_STAGES[step].label}
      stepDescription={BAYES_STAGES[step].desc}
      isPlaying={isPlaying}
      onTogglePlay={() => setIsPlaying((p) => !p)}
      onStepForward={() => setStep((s) => (s + 1) % BAYES_STAGES.length)}
      onStepBack={() =>
        setStep((s) => (s - 1 + BAYES_STAGES.length) % BAYES_STAGES.length)
      }
      onReset={() => {
        setIsPlaying(false);
        setPrevPct(1.0);
        setSensPct(98);
        setSpecPct(95);
        setStep(3);
      }}
      formulaHintQuery="Bayes"
      onOpenFormulaHint={onOpenFormulaHint}
      metrics={[
        {
          label: 'Xác suất Bayes P(B|+)',
          value: `${(pBGivenPos * 100).toFixed(1)}%`,
          tone: pBGivenPos < 0.5 ? 'rose' : 'teal',
        },
        {
          label: 'Xác suất toàn phần P(+)',
          value: `${(pPosTotal * 100).toFixed(2)}%`,
          tone: 'amber',
        },
        {
          label: 'Dương tính thật (trên 10.000)',
          value: `${tpCount} ca`,
          tone: 'teal',
        },
        {
          label: 'Dương tính giả (trên 10.000)',
          value: `${fpCount} ca`,
          tone: 'rose',
        },
      ]}
      examTrap="Bẫy đổi ngược điều kiện & Độ đặc hiệu: (1) Đề cho Độ đặc hiệu 95% tức là P(−|B̄) = 0,95 ⇒ nhánh Dương tính giả P(+|B̄) = 1 − 0,95 = 0,05 (rất hay thay nhầm 0,95!). (2) Đừng bao giờ nhầm P(B|+) với độ nhạy P(+|B) — với bệnh hiếm 1% và test chính xác 98%/95%, người dương tính chỉ có ~16,5% thực sự mắc bệnh!"
      controls={
        <div className="space-y-4">
          <label className="block space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-medium">Tỷ lệ bệnh nền P(B)</span>
              <span className="font-mono font-bold tabular-nums text-[#0F766E] dark:text-teal-300">
                {prevPct.toFixed(1)}%
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={20}
              step={0.5}
              value={prevPct}
              onChange={(e) => setPrevPct(Number(e.target.value))}
              className="w-full accent-[#0F766E]"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-medium">Độ nhạy P(+|B)</span>
              <span className="font-mono font-bold tabular-nums text-[#0F766E] dark:text-teal-300">
                {sensPct}%
              </span>
            </div>
            <input
              type="range"
              min={70}
              max={100}
              step={1}
              value={sensPct}
              onChange={(e) => setSensPct(Number(e.target.value))}
              className="w-full accent-[#0F766E]"
            />
          </label>

          <label className="block space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-medium">Độ đặc hiệu P(−|B̄)</span>
              <span className="font-mono font-bold tabular-nums text-amber-700 dark:text-amber-300">
                {specPct}% (DT giả: {(100 - specPct)}%)
              </span>
            </div>
            <input
              type="range"
              min={70}
              max={100}
              step={1}
              value={specPct}
              onChange={(e) => setSpecPct(Number(e.target.value))}
              className="w-full accent-[#0F766E]"
            />
          </label>

          {/* Live Ratio Bar of Positive Tests */}
          <div className="p-3 rounded-xl surface-soft border space-y-2 text-xs">
            <div className="flex justify-between font-semibold">
              <span>Trong {totalPosCount} ca test Dương tính (+):</span>
              <span className="font-mono text-[#0F766E] dark:text-teal-300">
                {(pBGivenPos * 100).toFixed(1)}% thật
              </span>
            </div>
            <div className="w-full h-3 rounded-full overflow-hidden flex bg-slate-200 dark:bg-slate-800">
              <div
                className="bg-[#0F766E] h-full transition-all"
                style={{ width: `${Math.max(2, pBGivenPos * 100)}%` }}
                title={`Dương tính thật: ${tpCount}`}
              />
              <div
                className="bg-[#E11D48] h-full transition-all"
                style={{ width: `${Math.max(0, (1 - pBGivenPos) * 100)}%` }}
                title={`Dương tính giả: ${fpCount}`}
              />
            </div>
            <div className="flex justify-between font-mono text-[10px]">
              <span className="text-[#0F766E] dark:text-teal-300 font-bold">
                ■ Bệnh thật ({tpCount})
              </span>
              <span className="text-[#E11D48] dark:text-rose-400 font-bold">
                ■ Khỏe nhưng DT giả ({fpCount})
              </span>
            </div>
          </div>
        </div>
      }
    >
      <svg
        viewBox="0 0 640 330"
        className="w-full h-auto max-h-[360px]"
        role="img"
        aria-label="Sơ đồ cây xác suất có điều kiện và công thức Bayes"
      >
        {/* Root Node */}
        <rect
          x="14"
          y="138"
          width="96"
          height="54"
          rx="12"
          className="fill-white dark:fill-[#1B1F27] stroke-slate-300 dark:stroke-slate-600"
          strokeWidth="2"
        />
        <text x="62" y="161" textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 text-[11px] font-bold">
          Quần thể
        </text>
        <text x="62" y="179" textAnchor="middle" className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]">
          10.000 người
        </text>

        {/* Tier 1 Edges */}
        <line
          x1="110"
          y1="156"
          x2="215"
          y2="92"
          stroke="#0F766E"
          strokeWidth={step >= 0 ? 3 : 1.5}
        />
        <line
          x1="110"
          y1="174"
          x2="215"
          y2="238"
          stroke="#64748B"
          strokeWidth={step >= 0 ? 3 : 1.5}
        />
        <text x="158" y="112" textAnchor="middle" className="fill-[#0F766E] dark:fill-teal-300 font-mono text-[11px] font-bold">
          P(B) = {pB.toFixed(3)}
        </text>
        <text x="158" y="228" textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 font-mono text-[11px] font-bold">
          P(B̄) = {pNotB.toFixed(3)}
        </text>

        {/* Tier 1 Nodes: B and Not B */}
        <rect
          x="215"
          y="64"
          width="110"
          height="52"
          rx="12"
          fill="#0F766E"
          fillOpacity={0.14}
          stroke="#0F766E"
          strokeWidth="2"
        />
        <text x="270" y="86" textAnchor="middle" className="fill-[#0F766E] dark:fill-teal-300 text-[11px] font-bold">
          Mắc bệnh (B)
        </text>
        <text x="270" y="104" textAnchor="middle" className="fill-slate-700 dark:fill-slate-300 font-mono text-[10px]">
          {Math.round(pB * 10000)} người
        </text>

        <rect
          x="215"
          y="214"
          width="110"
          height="52"
          rx="12"
          className="fill-slate-200/60 dark:fill-slate-800/80 stroke-slate-400 dark:stroke-slate-600"
          strokeWidth="2"
        />
        <text x="270" y="236" textAnchor="middle" className="fill-slate-800 dark:fill-slate-100 text-[11px] font-bold">
          Khỏe mạnh (B̄)
        </text>
        <text x="270" y="254" textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 font-mono text-[10px]">
          {Math.round(pNotB * 10000)} người
        </text>

        {/* Tier 2 Edges */}
        {/* B -> + (TP) */}
        <line
          x1="325"
          y1="82"
          x2="448"
          y2="46"
          stroke="#0F766E"
          strokeWidth={step >= 1 ? 3.5 : 1.5}
          className={step === 1 || step === 3 ? 'animate-dash-flow' : ''}
        />
        <text x="386" y="54" textAnchor="middle" className="fill-[#0F766E] dark:fill-teal-300 font-mono text-[10px] font-bold">
          P(+|B)={pPosGivenB.toFixed(2)}
        </text>

        {/* B -> - (FN) */}
        <line
          x1="325"
          y1="100"
          x2="448"
          y2="128"
          stroke="#94A3B8"
          strokeWidth="1.5"
        />
        <text x="386" y="128" textAnchor="middle" className="fill-slate-500 font-mono text-[10px]">
          P(−|B)={pNegGivenB.toFixed(2)}
        </text>

        {/* NotB -> + (FP) */}
        <line
          x1="325"
          y1="230"
          x2="448"
          y2="202"
          stroke="#E11D48"
          strokeWidth={step >= 2 ? 3.5 : 1.5}
          className={step === 2 || step === 3 ? 'animate-dash-flow' : ''}
        />
        <text x="386" y="204" textAnchor="middle" className="fill-[#E11D48] dark:fill-rose-400 font-mono text-[10px] font-bold">
          P(+|B̄)={pPosGivenNotB.toFixed(2)}
        </text>

        {/* NotB -> - (TN) */}
        <line
          x1="325"
          y1="250"
          x2="448"
          y2="284"
          stroke="#94A3B8"
          strokeWidth="1.5"
        />
        <text x="386" y="282" textAnchor="middle" className="fill-slate-500 font-mono text-[10px]">
          P(−|B̄)={pNegGivenNotB.toFixed(2)}
        </text>

        {/* Leaf Outcome Boxes */}
        {/* TP */}
        <rect
          x="448"
          y="20"
          width="176"
          height="50"
          rx="10"
          fill="#0F766E"
          fillOpacity={step >= 1 ? 0.2 : 0.08}
          stroke="#0F766E"
          strokeWidth={step >= 1 ? 2.2 : 1.2}
        />
        <text x="458" y="40" className="fill-[#0F766E] dark:fill-teal-300 text-[11px] font-bold">
          (+) Dương tính thật (TP)
        </text>
        <text x="458" y="58" className="fill-slate-800 dark:fill-slate-100 font-mono text-[10px] font-semibold">
          {pTP.toFixed(4)} ({tpCount} người)
        </text>

        {/* FN */}
        <rect
          x="448"
          y="102"
          width="176"
          height="46"
          rx="10"
          className="fill-slate-100 dark:fill-slate-800/60 stroke-slate-300 dark:stroke-slate-700"
          strokeWidth="1.2"
        />
        <text x="458" y="122" className="fill-slate-600 dark:fill-slate-300 text-[11px] font-semibold">
          (−) Âm tính giả (FN)
        </text>
        <text x="458" y="138" className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]">
          {pFN.toFixed(4)} ({Math.round(pFN * 10000)} người)
        </text>

        {/* FP */}
        <rect
          x="448"
          y="176"
          width="176"
          height="50"
          rx="10"
          fill="#E11D48"
          fillOpacity={step >= 2 ? 0.18 : 0.07}
          stroke="#E11D48"
          strokeWidth={step >= 2 ? 2.2 : 1.2}
        />
        <text x="458" y="196" className="fill-[#E11D48] dark:fill-rose-400 text-[11px] font-bold">
          (+) Dương tính giả (FP)
        </text>
        <text x="458" y="214" className="fill-slate-800 dark:fill-slate-100 font-mono text-[10px] font-semibold">
          {pFP.toFixed(4)} ({fpCount} người)
        </text>

        {/* TN */}
        <rect
          x="448"
          y="258"
          width="176"
          height="46"
          rx="10"
          className="fill-slate-100 dark:fill-slate-800/60 stroke-slate-300 dark:stroke-slate-700"
          strokeWidth="1.2"
        />
        <text x="458" y="278" className="fill-slate-600 dark:fill-slate-300 text-[11px] font-semibold">
          (−) Âm tính thật (TN)
        </text>
        <text x="458" y="294" className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]">
          {pTN.toFixed(4)} ({Math.round(pTN * 10000)} người)
        </text>
      </svg>
    </SimulatorPlayer>
  );
};
