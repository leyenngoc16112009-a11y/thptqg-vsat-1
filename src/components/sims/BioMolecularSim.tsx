import React, { useEffect, useState } from 'react';
import { SimulatorPlayer } from '../SimulatorPlayer';

interface BioMolecularSimProps {
  onOpenFormulaHint: (q: string) => void;
}

const DOGMA_STEPS = [
  {
    label: 'Bước 1: Nhân đôi ADN (Bán bảo toàn tại chạc chữ Y)',
    desc: 'Enzyme Helicase tháo xoắn ADN. DNA polymerase chỉ tổng hợp mạch mới theo chiều 5′→3′ nên trên mạch khuôn 3′→5′ tổng hợp LIÊN TỤC, còn mạch khuôn 5′→3′ tổng hợp GIÁN ĐOẠN thành các đoạn Okazaki rồi nối bằng DNA Ligase.',
  },
  {
    label: 'Bước 2: Phiên mã tổng hợp mRNA (Theo mạch gốc 3′→5′)',
    desc: 'RNA polymerase trượt dọc mạch gốc 3′→5′ của gen, lắp ráp các ribonucleotide tự do theo nguyên tắc bổ sung (A_gốc–U, T_gốc–A, G–C, C–G) tạo phân tử mRNA chiều 5′→3′.',
  },
  {
    label: 'Bước 3: Dịch mã — Ribosome trượt trên mRNA chiều 5′→3′',
    desc: 'Tiểu phần bé và lớn của Ribosome gắn vào bộ ba mở đầu 5′-AUG-3′ (mã hóa Met). Các phân tử tRNA mang đối mã khớp bổ sung lần lượt đưa amino acid (Met – Ala – Phe...) vào nối bằng liên kết peptit.',
  },
  {
    label: 'Bước 4: Kết thúc dịch mã (Bộ ba UAA / UAG / UGA)',
    desc: 'Khi Ribosome trượt gặp 1 trong 3 bộ ba kết thúc (5′-UAA-3′, UAG, UGA — không mã hóa aa), chuỗi polypeptide được giải phóng và cắt bỏ amino acid mở đầu Met để tạo protein hoàn chỉnh.',
  },
];

const OPERON_STEPS = [
  {
    label: 'Bước 1: Gen điều hòa lacI (nằm NGOÀI Operon) luôn phiên mã',
    desc: 'Gen điều hòa lacI không thuộc cấu trúc Operon Lac. Dù có hay không có lactose, lacI vẫn liên tục tổng hợp Protein ức chế.',
  },
  {
    label: 'Bước 2: Tương tác giữa Lactose (Allolactose) và Protein ức chế',
    desc: 'Khi KHÔNG có lactose, protein ức chế giữ nguyên cấu hình không gian và gắn chặt vào vùng vận hành O. Khi CÓ lactose, allolactose gắn làm biến đổi cấu hình khiến protein ức chế mất khả năng bám O.',
  },
  {
    label: 'Bước 3: Trạng thái trượt của RNA Polymerase tại vùng P → O',
    desc: 'RNA polymerase gắn vào vùng khởi động P. Nếu vùng O bị chặn (hoặc P bị đột biến hỏng), phiên mã bị ngắt. Nếu vùng O tự do (có lactose hoặc hỏng O/lacI), RNA polymerase trượt qua.',
  },
  {
    label: 'Bước 4: Biểu hiện cụm gen cấu trúc lacZ – lacY – lacA',
    desc: 'Cả 3 gen Z, Y, A cùng phiên mã thành 1 phân tử mRNA duy nhất nên luôn có SỐ LẦN PHIÊN MÃ BẰNG NHAU, tạo các enzyme phân giải lactose.',
  },
];

type OperonMutation = 'normal' | 'brokenP' | 'brokenO' | 'brokenI';

export const BioMolecularSim: React.FC<BioMolecularSimProps> = ({
  onOpenFormulaHint,
}) => {
  const [subMode, setSubMode] = useState<'dogma' | 'operon'>('operon');
  const [step, setStep] = useState(2);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasLactose, setHasLactose] = useState(false);
  const [mutation, setMutation] = useState<OperonMutation>('normal');

  const steps = subMode === 'dogma' ? DOGMA_STEPS : OPERON_STEPS;

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setStep((s) => (s + 1) % steps.length);
    }, 2400);
    return () => window.clearInterval(id);
  }, [isPlaying, steps.length]);

  // Compute Operon Lac ON/OFF state from biology rules
  const operonOn =
    mutation === 'brokenP'
      ? false
      : mutation === 'brokenO' || mutation === 'brokenI'
        ? true
        : hasLactose;

  const operonReason =
    mutation === 'brokenP'
      ? 'Hỏng vùng khởi động P → RNA pol không bám được ⇒ TẮT VĨNH VIỄN'
      : mutation === 'brokenO'
        ? 'Hỏng vùng vận hành O → Protein ức chế không bám được ⇒ BẬT LIÊN TỤC'
        : mutation === 'brokenI'
          ? 'Hỏng gen điều hòa lacI → Protein ức chế mất chức năng ⇒ BẬT LIÊN TỤC'
          : hasLactose
            ? 'Có Lactose → Bất hoạt Protein ức chế ⇒ BẬT PHIÊN MÃ'
            : 'Không có Lactose → Protein ức chế bám chặt O ⇒ TẮT PHIÊN MÃ';

  return (
    <SimulatorPlayer
      subject="Sinh học"
      title={
        subMode === 'dogma'
          ? 'Nhân đôi ADN — Phiên mã — Dịch mã'
          : 'Cơ chế Điều hòa Biểu hiện Gen (Operon Lac ở E. coli)'
      }
      equation={
        subMode === 'dogma'
          ? 'ADN (3′→5′) —Phiên mã→ mRNA (5′→3′) —Dịch mã→ Polypeptide'
          : 'lacI (ngoài) · [ P — O — lacZ — lacY — lacA ]'
      }
      stepIndex={step}
      totalSteps={steps.length}
      stepLabel={steps[step].label}
      stepDescription={
        subMode === 'operon'
          ? `${steps[step].desc} → Kết luận hiện tại: ${operonReason}.`
          : steps[step].desc
      }
      isPlaying={isPlaying}
      onTogglePlay={() => setIsPlaying((p) => !p)}
      onStepForward={() => setStep((s) => (s + 1) % steps.length)}
      onStepBack={() =>
        setStep((s) => (s - 1 + steps.length) % steps.length)
      }
      onReset={() => {
        setIsPlaying(false);
        setStep(0);
        setHasLactose(false);
        setMutation('normal');
      }}
      formulaHintQuery={subMode === 'operon' ? 'Operon' : 'Chiều dài DNA'}
      onOpenFormulaHint={onOpenFormulaHint}
      metrics={
        subMode === 'dogma'
          ? [
              { label: 'Chiều tổng hợp ADN mới', value: '5′ → 3′ (bắt buộc)', tone: 'teal' },
              { label: 'Mạch khuôn phiên mã', value: '3′ → 5′ (gốc)', tone: 'default' },
              { label: 'Bộ ba mở đầu · Kết thúc', value: 'AUG · UAA/UAG/UGA', tone: 'amber' },
              { label: 'Số aa chuỗi hoàn chỉnh', value: 'rN/3 − 2 (cắt Met)', tone: 'rose' },
            ]
          : [
              {
                label: 'Trạng thái Operon Lac',
                value: operonOn ? '● ĐANG BẬT (Phiên mã)' : '■ ĐANG TẮT (Bị chặn)',
                tone: operonOn ? 'teal' : 'rose',
              },
              {
                label: 'Môi trường Lactose',
                value: hasLactose ? 'Có Lactose' : 'Không có Lactose',
                tone: hasLactose ? 'teal' : 'default',
              },
              {
                label: 'Gen điều hòa lacI',
                value: 'Nằm NGOÀI · Luôn phiên mã',
                tone: 'amber',
              },
              {
                label: 'Tỷ lệ phiên mã Z : Y : A',
                value: operonOn ? '1 : 1 : 1 (Chung mRNA)' : '0 : 0 : 0',
                tone: 'default',
              },
            ]
      }
      examTrap={
        subMode === 'operon'
          ? '3 bẫy kinh điển Operon Lac: (1) Gen điều hòa lacI KHÔNG nằm trong cấu trúc Operon Lac và phiên mã ngay cả khi KHÔNG có lactose! (2) Chất cảm ứng allolactose bám vào PROTEIN ỨC CHẾ (không phải bám vào vùng O). (3) Đột biến hỏng P làm tắt vĩnh viễn, còn hỏng O hoặc lacI làm bật liên tục!'
          : 'Phân biệt kỹ: Số amino acid môi trường cung cấp cho 1 lần dịch mã là (rN/3 − 1), nhưng số amino acid trong chuỗi polypeptide HOÀN CHỈNH sau khi cắt bỏ mở đầu Met là (rN/3 − 2). Ngoài ra, trên chạc chữ Y chỉ có 1 mạch tổng hợp liên tục!'
      }
      controls={
        <div className="space-y-4">
          {/* Sub-mode switcher */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold">Chọn mô hình phân tử</div>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl surface-soft border">
              <button
                type="button"
                onClick={() => {
                  setSubMode('operon');
                  setStep(2);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  subMode === 'operon'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                Operon Lac (E. coli)
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubMode('dogma');
                  setStep(0);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  subMode === 'dogma'
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                Nhân đôi → Dịch mã
              </button>
            </div>
          </div>

          {subMode === 'operon' ? (
            <>
              {/* Lactose Switch */}
              <div className="space-y-1.5">
                <div className="text-xs font-semibold">Nồng độ đường Lactose trong môi trường</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setHasLactose(false)}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                      !hasLactose
                        ? 'bg-[#E11D48] text-white border-[#E11D48]'
                        : 'surface-soft hover:border-[#0F766E]'
                    }`}
                  >
                    Không có Lactose
                  </button>
                  <button
                    type="button"
                    onClick={() => setHasLactose(true)}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                      hasLactose
                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                        : 'surface-soft hover:border-[#0F766E]'
                    }`}
                  >
                    Có Lactose (+)
                  </button>
                </div>
              </div>

              {/* Mutation Tester */}
              <div className="space-y-1.5">
                <div className="text-xs font-semibold">Thử nghiệm đột biến đề thi THPTQG</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['normal', 'Bình thường'],
                      ['brokenP', 'Đột biến hỏng P'],
                      ['brokenO', 'Đột biến hỏng O'],
                      ['brokenI', 'Đột biến hỏng lacI'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMutation(id)}
                      className={`px-2.5 py-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                        mutation === id
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'surface-soft hover:border-[#0F766E]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold">Chọn nhanh giai đoạn luồng thông tin</div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  '1. Nhân đôi ADN',
                  '2. Phiên mã mRNA',
                  '3. Dịch mã Ribosome',
                  '4. Bộ ba kết thúc',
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
          )}
        </div>
      }
    >
      {subMode === 'operon' ? (
        <svg
          viewBox="0 0 640 315"
          className="w-full h-auto max-h-[350px]"
          role="img"
          aria-label="Sơ đồ cơ chế điều hòa Operon Lac ở E. coli"
        >
          {/* Bracket showing what belongs to Operon Lac */}
          <path
            d="M 185 68 L 185 56 L 606 56 L 606 68"
            fill="none"
            stroke="#0F766E"
            strokeWidth="2"
          />
          <text
            x="395"
            y="48"
            textAnchor="middle"
            className="fill-[#0F766E] dark:fill-teal-300 font-mono text-[11px] font-bold"
          >
            CẤU TRÚC OPERON LAC (P · O · lacZ · lacY · lacA)
          </text>

          {/* Note that lacI is OUTSIDE */}
          <text
            x="80"
            y="48"
            textAnchor="middle"
            className="fill-amber-700 dark:fill-amber-300 font-mono text-[10px] font-bold"
          >
            Nằm NGOÀI Operon
          </text>

          {/* DNA Backbone */}
          <line x1="20" y1="108" x2="620" y2="108" stroke="currentColor" strokeOpacity={0.45} strokeWidth="6" />

          {/* Gene blocks */}
          {/* lacI */}
          <rect
            x="34"
            y="84"
            width="94"
            height="48"
            rx="8"
            fill={mutation === 'brokenI' ? '#E11D48' : '#D97706'}
            fillOpacity={0.85}
          />
          <text x="81" y="106" textAnchor="middle" className="fill-white font-mono text-[12px] font-bold">
            lacI
          </text>
          <text x="81" y="122" textAnchor="middle" className="fill-white/90 text-[9px]">
            {mutation === 'brokenI' ? 'HỎNG' : 'Điều hòa'}
          </text>

          {/* Promoter P */}
          <rect
            x="185"
            y="84"
            width="76"
            height="48"
            rx="8"
            fill={mutation === 'brokenP' ? '#E11D48' : '#0284C7'}
            fillOpacity={0.88}
          />
          <text x="223" y="106" textAnchor="middle" className="fill-white font-mono text-[12px] font-bold">
            P
          </text>
          <text x="223" y="122" textAnchor="middle" className="fill-white/90 text-[9px]">
            {mutation === 'brokenP' ? 'HỎNG P' : 'Khởi động'}
          </text>

          {/* Operator O */}
          <rect
            x="270"
            y="84"
            width="76"
            height="48"
            rx="8"
            fill={mutation === 'brokenO' ? '#E11D48' : '#7C3AED'}
            fillOpacity={0.85}
          />
          <text x="308" y="106" textAnchor="middle" className="fill-white font-mono text-[12px] font-bold">
            O
          </text>
          <text x="308" y="122" textAnchor="middle" className="fill-white/90 text-[9px]">
            {mutation === 'brokenO' ? 'HỎNG O' : 'Vận hành'}
          </text>

          {/* Structural genes Z, Y, A */}
          {[
            { name: 'lacZ', x: 356 },
            { name: 'lacY', x: 442 },
            { name: 'lacA', x: 528 },
          ].map((g) => (
            <g key={g.name}>
              <rect
                x={g.x}
                y="84"
                width="78"
                height="48"
                rx="8"
                fill={operonOn ? '#0F766E' : '#475569'}
              />
              <text
                x={g.x + 39}
                y="113"
                textAnchor="middle"
                className="fill-white font-mono text-[12px] font-bold"
              >
                {g.name}
              </text>
            </g>
          ))}

          {/* Repressor Protein produced by lacI */}
          <path
            d="M 81 134 L 81 182"
            stroke="#D97706"
            strokeWidth="2.5"
            strokeDasharray="4 3"
          />
          {operonOn ? (
            // Repressor inactivated (floating down)
            <g>
              <rect
                x="110"
                y="196"
                width="146"
                height="46"
                rx="14"
                fill="#D97706"
                fillOpacity={0.22}
                stroke="#D97706"
                strokeWidth="2"
              />
              <text x="183" y="216" textAnchor="middle" className="fill-amber-800 dark:fill-amber-300 font-mono text-[10px] font-bold">
                Protein ức chế BẤT HOẠT
              </text>
              <text x="183" y="232" textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-[10px]">
                {hasLactose ? '+ Allolactose gắn vào' : 'Không bám được vùng O'}
              </text>
            </g>
          ) : (
            // Repressor blocking Operator O (unless P is broken)
            mutation !== 'brokenP' && (
              <g>
                <rect
                  x="274"
                  y="136"
                  width="68"
                  height="42"
                  rx="12"
                  fill="#E11D48"
                />
                <text x="308" y="155" textAnchor="middle" className="fill-white font-mono text-[10px] font-bold">
                  ỨC CHẾ
                </text>
                <text x="308" y="169" textAnchor="middle" className="fill-white/90 text-[9px]">
                  Chặn vùng O
                </text>
              </g>
            )
          )}

          {/* RNA Polymerase */}
          {mutation !== 'brokenP' && (
            <g>
              <ellipse
                cx={operonOn ? 430 : 223}
                cy="158"
                rx="40"
                ry="22"
                fill="#0284C7"
                fillOpacity={0.9}
              />
              <text
                x={operonOn ? 430 : 223}
                y="162"
                textAnchor="middle"
                className="fill-white font-mono text-[10px] font-bold"
              >
                RNA pol
              </text>
            </g>
          )}

          {/* mRNA output when ON */}
          {operonOn ? (
            <g>
              <path
                d="M 358 214 L 602 214"
                stroke="#0F766E"
                strokeWidth="5"
                strokeLinecap="round"
                className="animate-dash-flow"
              />
              <text x="480" y="204" textAnchor="middle" className="fill-[#0F766E] dark:fill-teal-300 font-mono text-[11px] font-bold">
                mRNA chung (5′ → 3′) · lacZ = lacY = lacA
              </text>
              <text x="480" y="242" textAnchor="middle" className="fill-slate-700 dark:fill-slate-200 text-[11px] font-semibold">
                → Dịch mã tạo 3 enzyme phân giải đường Lactose
              </text>
            </g>
          ) : (
            <g>
              <rect
                x="358"
                y="198"
                width="248"
                height="48"
                rx="12"
                fill="#E11D48"
                fillOpacity={0.12}
                stroke="#E11D48"
                strokeWidth="1.5"
              />
              <text x="482" y="218" textAnchor="middle" className="fill-[#E11D48] dark:fill-rose-400 font-mono text-[11px] font-bold">
                ■ PHIÊN MÃ BỊ NGẮT (TẮT)
              </text>
              <text x="482" y="236" textAnchor="middle" className="fill-slate-700 dark:fill-slate-300 text-[10px]">
                {mutation === 'brokenP'
                  ? 'RNA pol không gắn được vào vùng P'
                  : 'Protein ức chế chặn lối đi tại vùng O'}
              </text>
            </g>
          )}

          {/* Status Banner at bottom */}
          <text
            x="320"
            y="296"
            textAnchor="middle"
            className="fill-slate-600 dark:fill-slate-300 font-mono text-[11px] font-semibold"
          >
            {operonReason}
          </text>
        </svg>
      ) : (
        <svg
          viewBox="0 0 640 315"
          className="w-full h-auto max-h-[350px]"
          role="img"
          aria-label="Sơ đồ nhân đôi ADN, phiên mã mRNA và dịch mã tại Ribosome"
        >
          {/* Stage 1: Replication Y-fork */}
          <g opacity={step === 0 ? 1 : 0.45}>
            <text x="20" y="26" className="fill-[#0F766E] dark:fill-teal-300 font-mono text-[11px] font-bold">
              1. NHÂN ĐÔI ADN (Chạc chữ Y · 5′→3′)
            </text>
            {/* Parent DNA */}
            <path d="M 24 68 L 120 68 L 260 44" fill="none" stroke="#0284C7" strokeWidth="4" />
            <path d="M 24 84 L 120 84 L 260 108" fill="none" stroke="#0284C7" strokeWidth="4" />
            {/* Leading strand (continuous) */}
            <path
              d="M 132 64 L 255 54"
              fill="none"
              stroke="#0F766E"
              strokeWidth="3.5"
              className={step === 0 ? 'animate-dash-flow' : ''}
            />
            <text x="268" y="54" className="fill-[#0F766E] dark:fill-teal-300 font-mono text-[10px] font-bold">
              Mạch liên tục (5′→3′)
            </text>
            {/* Lagging strand (Okazaki fragments) */}
            <line x1="138" y1="88" x2="170" y2="92" stroke="#E11D48" strokeWidth="3.5" />
            <line x1="178" y1="93" x2="212" y2="97" stroke="#E11D48" strokeWidth="3.5" />
            <line x1="220" y1="98" x2="254" y2="102" stroke="#E11D48" strokeWidth="3.5" />
            <text x="268" y="106" className="fill-[#E11D48] dark:fill-rose-400 font-mono text-[10px] font-bold">
              Đoạn Okazaki + Ligase
            </text>
          </g>

          {/* Stage 2: Transcription */}
          <g opacity={step === 1 ? 1 : 0.45}>
            <text x="20" y="148" className="fill-sky-700 dark:fill-sky-300 font-mono text-[11px] font-bold">
              2. PHIÊN MÃ (Mạch gốc 3′→5′ ⇒ mRNA 5′→3′)
            </text>
            <rect x="24" y="158" width="590" height="22" rx="6" fill="#0284C7" fillOpacity={0.14} />
            <text x="34" y="173" className="fill-slate-800 dark:fill-slate-100 font-mono text-[11px]">
              ADN gốc 3′ — T A C · C G A · A A G · A T T — 5′
            </text>
            <text x="360" y="173" className="fill-[#0F766E] dark:fill-teal-300 font-mono text-[11px] font-bold">
              ⇒ mRNA 5′ — A U G · G C U · U U C · U A A — 3′
            </text>
          </g>

          {/* Stage 3 & 4: Translation at Ribosome */}
          <g opacity={step >= 2 ? 1 : 0.45}>
            <text x="20" y="212" className="fill-amber-700 dark:fill-amber-300 font-mono text-[11px] font-bold">
              3 &amp; 4. DỊCH MÃ TẠI RIBOSOME (Trượt 5′→3′ · Dừng tại UAA)
            </text>
            {/* mRNA track */}
            <line x1="24" y1="268" x2="616" y2="268" stroke="#0F766E" strokeWidth="4" />
            {/* Ribosome body moves with step */}
            <rect
              x={step === 3 ? 430 : 210}
              y="224"
              width="136"
              height="68"
              rx="22"
              fill="#D97706"
              fillOpacity={0.2}
              stroke="#D97706"
              strokeWidth="2.5"
            />
            <text
              x={step === 3 ? 498 : 278}
              y="244"
              textAnchor="middle"
              className="fill-amber-800 dark:fill-amber-300 font-mono text-[10px] font-bold"
            >
              {step === 3 ? 'DỪNG (UAA)' : 'RIBOSOME (5′→3′)'}
            </text>

            {/* Codons on mRNA */}
            {[
              { codon: 'AUG', aa: 'Met', x: 110, stop: false },
              { codon: 'GCU', aa: 'Ala', x: 245, stop: false },
              { codon: 'UUC', aa: 'Phe', x: 375, stop: false },
              { codon: 'UAA', aa: 'STOP', x: 500, stop: true },
            ].map((c) => (
              <g key={c.codon}>
                <rect
                  x={c.x - 28}
                  y="256"
                  width="56"
                  height="24"
                  rx="6"
                  fill={c.stop ? '#E11D48' : '#0F766E'}
                />
                <text
                  x={c.x}
                  y="272"
                  textAnchor="middle"
                  className="fill-white font-mono text-[11px] font-bold"
                >
                  {c.codon}
                </text>
                <text
                  x={c.x}
                  y="302"
                  textAnchor="middle"
                  className={`font-mono text-[11px] font-bold ${
                    c.stop
                      ? 'fill-[#E11D48] dark:fill-rose-400'
                      : 'fill-slate-700 dark:fill-slate-200'
                  }`}
                >
                  {c.aa}
                </text>
              </g>
            ))}
          </g>
        </svg>
      )}
    </SimulatorPlayer>
  );
};
