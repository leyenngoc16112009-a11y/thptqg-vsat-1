import React, { useEffect, useMemo, useState } from 'react';
import { SimulatorPlayer } from '../SimulatorPlayer';

interface MathCubicSimProps {
  onOpenFormulaHint: (q: string) => void;
}

const CUBIC_LANDMARKS = [
  { x: -1.7, label: 'Bước 1: Khoảng bên trái (Kiểm tra dấu đạo hàm f′)' },
  { x: -1.0, label: 'Bước 2: Điểm cực trị thứ nhất (f′(x) = 0, tiếp tuyến nằm ngang)' },
  { x: 0.0, label: 'Bước 3: Điểm uốn I (f″(x) = 0, tâm đối xứng của đồ thị)' },
  { x: 1.0, label: 'Bước 4: Điểm cực trị thứ hai (f′(x) đổi dấu ngược lại)' },
  { x: 1.7, label: 'Bước 5: Khoảng bên phải (f′(x) cùng dấu với hệ số a)' },
];

export const MathCubicSim: React.FC<MathCubicSimProps> = ({
  onOpenFormulaHint,
}) => {
  const [coeffA, setCoeffA] = useState<1 | -1>(1);
  const [coeffC, setCoeffC] = useState<number>(-3); // y = a(x^3 + c*x)
  const [x0, setX0] = useState<number>(-1.6);
  const [isPlaying, setIsPlaying] = useState(false);

  // Use clean canonical form y = a*x^3 + c*x (so when a=1, c=-3 -> y = x^3 - 3x, extrema at ±1)
  const f = (x: number) => coeffA * x * x * x + coeffC * x;
  const df = (x: number) => 3 * coeffA * x * x + coeffC;
  const d2f = (x: number) => 6 * coeffA * x;

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setX0((prev) => {
        const next = +(prev + 0.08).toFixed(2);
        return next > 2.1 ? -2.1 : next;
      });
    }, 90);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const y0 = f(x0);
  const slope = df(x0);
  const secondDeriv = d2f(x0);

  // Critical points where 3*a*x^2 + c = 0 -> x^2 = -c/(3a)
  const critSq = -coeffC / (3 * coeffA);
  const hasExtrema = critSq > 0.01;
  const xCrit = hasExtrema ? Math.sqrt(critSq) : null;

  const isZeroSlope = Math.abs(slope) < 0.16;
  const slopeState = isZeroSlope
    ? {
        color: '#D97706',
        tone: 'amber' as const,
        tag: '● TIẾP TUYẾN NGANG (f′ ≈ 0)',
      }
    : slope > 0
      ? {
          color: '#0F766E',
          tone: 'teal' as const,
          tag: '▲ ĐỒNG BIẾN (f′ > 0)',
        }
      : {
          color: '#E11D48',
          tone: 'rose' as const,
          tag: '▼ NGHỊCH BIẾN (f′ < 0)',
        };

  // Map math coords (x in [-2.6, 2.6], y in [-5, 5]) to SVG (640 x 320)
  const toSvgX = (x: number) => 320 + x * 108;
  const toSvgY = (y: number) => 160 - y * 28;

  const curvePath = useMemo(() => {
    const pts: string[] = [];
    for (let x = -2.45; x <= 2.45; x += 0.05) {
      const y = f(x);
      if (Math.abs(y) > 6.5) continue;
      pts.push(
        `${pts.length === 0 ? 'M' : 'L'} ${toSvgX(x).toFixed(1)} ${toSvgY(y).toFixed(1)}`
      );
    }
    return pts.join(' ');
  }, [coeffA, coeffC]);

  const derivPath = useMemo(() => {
    const pts: string[] = [];
    for (let x = -2.4; x <= 2.4; x += 0.06) {
      const dy = df(x);
      if (Math.abs(dy) > 6.5) continue;
      pts.push(
        `${pts.length === 0 ? 'M' : 'L'} ${toSvgX(x).toFixed(1)} ${toSvgY(dy).toFixed(1)}`
      );
    }
    return pts.join(' ');
  }, [coeffA, coeffC]);

  // Tangent line segment around x0
  const dx = 0.85;
  const tx1 = x0 - dx;
  const ty1 = y0 + slope * -dx;
  const tx2 = x0 + dx;
  const ty2 = y0 + slope * dx;

  const stepIdx =
    x0 < -1.2
      ? 0
      : x0 < -0.45
        ? 1
        : x0 < 0.45
          ? 2
          : x0 < 1.2
            ? 3
            : 4;

  const eqStr = `y = ${coeffA === 1 ? '' : '−'}x³ ${coeffC >= 0 ? '+' : '−'} ${Math.abs(coeffC)}x`;
  const dfStr = `y′ = ${coeffA === 1 ? '3' : '−3'}x² ${coeffC >= 0 ? '+' : '−'} ${Math.abs(coeffC)}`;

  const stepDesc = isZeroSlope
    ? `Tại x₀ = ${x0.toFixed(2)}, hệ số góc tiếp tuyến f′(x₀) ≈ 0 nên tiếp tuyến NẰM NGANG (song song trục Ox). Vì f″(x₀) = ${secondDeriv.toFixed(2)}, điểm này là ${
        Math.abs(secondDeriv) < 0.25
          ? 'điểm uốn ngang (KHÔNG phải cực trị!)'
          : secondDeriv < 0
            ? 'điểm CỰC ĐẠI của hàm số.'
            : 'điểm CỰC TIỂU của hàm số.'
      }`
    : slope > 0
      ? `Tại x₀ = ${x0.toFixed(2)}, đạo hàm f′(x₀) = +${slope.toFixed(2)} > 0 ⇒ tiếp tuyến hướng LÊN (màu xanh Teal), hàm số đang ĐỒNG BIẾN.`
      : `Tại x₀ = ${x0.toFixed(2)}, đạo hàm f′(x₀) = ${slope.toFixed(2)} < 0 ⇒ tiếp tuyến hướng XUỐNG (màu đỏ Rose), hàm số đang NGHỊCH BIẾN.`;

  return (
    <SimulatorPlayer
      subject="Toán học"
      title="Khảo sát Hàm số bậc 3 & Tiếp tuyến đổi màu theo dấu f′(x)"
      equation={`${eqStr}  |  ${dfStr}`}
      stepIndex={stepIdx}
      totalSteps={CUBIC_LANDMARKS.length}
      stepLabel={`${CUBIC_LANDMARKS[stepIdx].label} · ${slopeState.tag}`}
      stepDescription={stepDesc}
      isPlaying={isPlaying}
      onTogglePlay={() => setIsPlaying((p) => !p)}
      onStepForward={() => {
        setIsPlaying(false);
        const nextIdx = (stepIdx + 1) % CUBIC_LANDMARKS.length;
        setX0(CUBIC_LANDMARKS[nextIdx].x);
      }}
      onStepBack={() => {
        setIsPlaying(false);
        const prevIdx =
          (stepIdx - 1 + CUBIC_LANDMARKS.length) % CUBIC_LANDMARKS.length;
        setX0(CUBIC_LANDMARKS[prevIdx].x);
      }}
      onReset={() => {
        setIsPlaying(false);
        setCoeffA(1);
        setCoeffC(-3);
        setX0(-1.6);
      }}
      formulaHintQuery="Đạo hàm"
      onOpenFormulaHint={onOpenFormulaHint}
      metrics={[
        { label: 'Điểm tiếp xúc M(x₀; y₀)', value: `(${x0.toFixed(2)}; ${y0.toFixed(2)})`, tone: 'default' },
        { label: 'Hệ số góc k = f′(x₀)', value: `${slope >= 0 ? '+' : ''}${slope.toFixed(2)}`, tone: slopeState.tone },
        { label: 'Số điểm cực trị', value: hasExtrema && xCrit ? `2 cực trị (x = ±${xCrit.toFixed(2)})` : '0 cực trị (Đơn điệu ℝ)', tone: hasExtrema ? 'teal' : 'amber' },
        { label: 'Đạo hàm cấp 2 f″(x₀)', value: secondDeriv.toFixed(2), tone: 'default' },
      ]}
      examTrap="Bẫy cực trị hàm bậc 3: Khi c = 0 (vd y = x³), phương trình y′ = 3x² = 0 có nghiệm KÉP x = 0 nên y′ KHÔNG đổi dấu → hàm số KHÔNG có cực trị nào dù tiếp tuyến tại O nằm ngang! Hãy kéo thanh trượt c về 0 để tự kiểm chứng trực quan."
      controls={
        <div className="space-y-4">
          {/* Coefficient a */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold">Dấu hệ số bậc cao nhất (a)</div>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl surface-soft border">
              <button
                type="button"
                onClick={() => {
                  setCoeffA(1);
                  setCoeffC(-3);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  coeffA === 1
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                a = +1 (Nhánh cuối đi lên)
              </button>
              <button
                type="button"
                onClick={() => {
                  setCoeffA(-1);
                  setCoeffC(3);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  coeffA === -1
                    ? 'bg-[#E11D48] text-white'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                a = −1 (Nhánh cuối đi xuống)
              </button>
            </div>
          </div>

          {/* Coefficient c */}
          <label className="block space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-medium">Tham số c (thử c = 0 để xem nghiệm kép)</span>
              <span className="font-mono font-bold tabular-nums text-[#0F766E] dark:text-teal-300">
                c = {coeffC}
              </span>
            </div>
            <input
              type="range"
              min={-4}
              max={4}
              step={1}
              value={coeffC}
              onChange={(e) => setCoeffC(Number(e.target.value))}
              className="w-full accent-[#0F766E]"
            />
          </label>

          {/* Moving x0 */}
          <label className="block space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-medium">Hoành độ tiếp điểm (x₀)</span>
              <span className="font-mono font-bold tabular-nums text-[#0F766E] dark:text-teal-300">
                x₀ = {x0.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={-2.1}
              max={2.1}
              step={0.05}
              value={x0}
              onChange={(e) => {
                setIsPlaying(false);
                setX0(Number(e.target.value));
              }}
              className="w-full accent-[#0F766E]"
            />
          </label>

          {/* Mini Variation Sign Legend */}
          <div className="p-3 rounded-xl surface-soft border text-xs space-y-1.5">
            <div className="font-semibold">Mã màu tiếp tuyến theo dấu đạo hàm:</div>
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span className="text-[#0F766E] dark:text-teal-300 font-bold">▲ Xanh Teal</span>
              <span>f′(x₀) &gt; 0 (Đồng biến)</span>
            </div>
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span className="text-[#E11D48] dark:text-rose-400 font-bold">▼ Đỏ Rose</span>
              <span>f′(x₀) &lt; 0 (Nghịch biến)</span>
            </div>
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span className="text-amber-700 dark:text-amber-300 font-bold">● Hổ phách</span>
              <span>f′(x₀) = 0 (Tiếp tuyến ngang)</span>
            </div>
          </div>
        </div>
      }
    >
      <svg
        viewBox="0 0 640 320"
        className="w-full h-auto max-h-[360px]"
        role="img"
        aria-label="Đồ thị hàm số bậc 3 và tiếp tuyến đổi màu theo dấu đạo hàm"
      >
        {/* Coordinate Grid */}
        {[-2, -1, 1, 2].map((gx) => (
          <g key={`gx-${gx}`}>
            <line
              x1={toSvgX(gx)}
              y1="14"
              x2={toSvgX(gx)}
              y2="306"
              stroke="currentColor"
              strokeOpacity={0.1}
            />
            <text
              x={toSvgX(gx)}
              y="176"
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
            >
              {gx}
            </text>
          </g>
        ))}
        {[-4, -2, 2, 4].map((gy) => (
          <g key={`gy-${gy}`}>
            <line
              x1="24"
              y1={toSvgY(gy)}
              x2="616"
              y2={toSvgY(gy)}
              stroke="currentColor"
              strokeOpacity={0.1}
            />
            <text
              x="312"
              y={toSvgY(gy) + 4}
              textAnchor="end"
              className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
            >
              {gy}
            </text>
          </g>
        ))}

        {/* Axes Ox, Oy */}
        <line x1="24" y1="160" x2="616" y2="160" stroke="currentColor" strokeOpacity={0.45} strokeWidth="1.5" />
        <line x1="320" y1="14" x2="320" y2="306" stroke="currentColor" strokeOpacity={0.45} strokeWidth="1.5" />
        <text x="608" y="152" className="fill-slate-600 dark:fill-slate-300 font-mono text-[11px] font-bold">
          x
        </text>
        <text x="328" y="24" className="fill-slate-600 dark:fill-slate-300 font-mono text-[11px] font-bold">
          y
        </text>

        {/* Derivative Reference Parabola f'(x) */}
        <path
          d={derivPath}
          fill="none"
          stroke="#64748B"
          strokeOpacity={0.42}
          strokeWidth="1.75"
          strokeDasharray="5 5"
        />

        {/* Cubic Curve f(x) */}
        <path
          d={curvePath}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.85}
          strokeWidth="3"
        />

        {/* Extrema Markers */}
        {hasExtrema && xCrit && (
          <>
            {[-xCrit, xCrit].map((cx) => {
              const cy = f(cx);
              const isMax = d2f(cx) < 0;
              return (
                <g key={cx}>
                  <circle
                    cx={toSvgX(cx)}
                    cy={toSvgY(cy)}
                    r="5"
                    fill="#D97706"
                  />
                  <text
                    x={toSvgX(cx)}
                    y={toSvgY(cy) + (isMax ? -11 : 18)}
                    textAnchor="middle"
                    className="fill-amber-700 dark:fill-amber-300 font-mono text-[10px] font-bold"
                  >
                    {isMax ? 'CĐ' : 'CT'} ({cx.toFixed(1)}; {cy.toFixed(1)})
                  </text>
                </g>
              );
            })}
          </>
        )}

        {/* Dynamic Color-Shifting Tangent Line */}
        <line
          x1={toSvgX(tx1)}
          y1={toSvgY(ty1)}
          x2={toSvgX(tx2)}
          y2={toSvgY(ty2)}
          stroke={slopeState.color}
          strokeWidth="3.5"
          strokeLinecap="round"
        />

        {/* Tangent Point M(x0, y0) */}
        <line
          x1={toSvgX(x0)}
          y1="160"
          x2={toSvgX(x0)}
          y2={toSvgY(y0)}
          stroke={slopeState.color}
          strokeOpacity={0.45}
          strokeDasharray="3 3"
        />
        <circle
          cx={toSvgX(x0)}
          cy={toSvgY(y0)}
          r="7"
          fill="#FFFFFF"
          stroke={slopeState.color}
          strokeWidth="3.5"
        />

        {/* Dynamic Readout Tag inside Canvas */}
        <rect
          x="22"
          y="16"
          width="230"
          height="50"
          rx="10"
          className="fill-white/90 dark:fill-[#1B1F27]/90 stroke-slate-300 dark:stroke-slate-700"
          strokeWidth="1.2"
        />
        <text
          x="34"
          y="36"
          fill={slopeState.color}
          className="font-mono text-[11px] font-bold"
        >
          {slopeState.tag}
        </text>
        <text
          x="34"
          y="54"
          className="fill-slate-700 dark:fill-slate-300 font-mono text-[11px]"
        >
          f′({x0.toFixed(2)}) = {slope >= 0 ? '+' : ''}{slope.toFixed(2)} · f(x) nét liền, f′(x) nét đứt
        </text>
      </svg>
    </SimulatorPlayer>
  );
};
