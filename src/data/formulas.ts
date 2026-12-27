import type { FormulaItem } from '../types/b00';

export const DEFAULT_B00_FORMULAS: FormulaItem[] = [
  // ===================== TOÁN HỌC (LỚP 12) =====================
  {
    id: 'fm-t1',
    subject: 'Toán học',
    topic: 'Đạo hàm & Khảo sát hàm số',
    name: 'Đạo hàm hàm hợp, Tiếp tuyến & Điều kiện cực trị',
    formula:
      "(u·v)' = u'v + uv' | (u/v)' = (u'v - uv')/v² | (ln|u|)' = u'/u | (e^u)' = u'e^u | Tiếp tuyến: y = f'(x_0)(x - x_0) + f(x_0)",
    entries: [
      {
        label: 'Quy tắc đạo hàm tích và thương:',
        latex: "(u \\cdot v)' = u'v + uv', \\qquad \\left(\\frac{u}{v}\\right)' = \\frac{u'v - uv'}{v^2}",
      },
      {
        label: 'Đạo hàm hàm hợp Mũ – Logarit:',
        latex: "(\\ln|u|)' = \\frac{u'}{u}, \\qquad (e^u)' = u' \\cdot e^u, \\qquad (a^u)' = u' \\cdot a^u \\ln a",
      },
      {
        label: 'Phương trình tiếp tuyến tại điểm $M(x_0; y_0)$:',
        latex: "y = f'(x_0)(x - x_0) + f(x_0)",
      },
      {
        label: 'Điều kiện tồn tại cực trị tại $x_0$:',
        latex: "x_0 \\text{ là cực trị} \\iff f'(x) \\text{ đổi dấu khi qua } x_0",
      },
    ],
    units:
      "$f'(x_0) = k$ là hệ số góc tiếp tuyến; $f'(x) > 0$ hàm đồng biến, $f'(x) < 0$ hàm nghịch biến; $f''(x_0) < 0 \\Rightarrow$ Cực đại, $f''(x_0) > 0 \\Rightarrow$ Cực tiểu.",
    trap:
      "$f'(x_0) = 0$ CHƯA ĐỦ kết luận $x_0$ là điểm cực trị (vd: $y = x^3$ có $y'(0) = 0$ nhưng không đổi dấu nên không có cực trị). Tuyệt đối không dùng dấu hợp ($\\cup$) nối các khoảng đơn điệu tách rời.",
  },
  {
    id: 'fm-t2',
    subject: 'Toán học',
    topic: 'Nguyên hàm & Tích phân',
    name: 'Bảng Nguyên hàm cốt lõi & Tích phân từng phần',
    formula:
      '∫ x^α dx = x^(α+1)/(α+1) + C | ∫ (1/x) dx = ln|x| + C | ∫_a^b f(x) dx = F(b) - F(a) | ∫_a^b u dv = [uv]_a^b - ∫_a^b v du',
    entries: [
      {
        label: 'Nguyên hàm lũy thừa và phân thức cơ bản:',
        latex: '\\int x^\\alpha\\,dx = \\frac{x^{\\alpha + 1}}{\\alpha + 1} + C \\; (\\alpha \\neq -1), \\qquad \\int \\frac{1}{x}\\,dx = \\ln|x| + C',
      },
      {
        label: 'Nguyên hàm hàm hợp bậc nhất:',
        latex: '\\int f(ax + b)\\,dx = \\frac{1}{a}\\,F(ax + b) + C \\quad (a \\neq 0)',
      },
      {
        label: 'Công thức Newton – Leibniz:',
        latex: '\\int_a^b f(x)\\,dx = F(b) - F(a)',
      },
      {
        label: 'Tích phân từng phần (ưu tiên đặt $u$: Nhất Log – Nhì Đa – Tam Lượng – Tứ Mũ):',
        latex: '\\int_a^b u\\,dv = \\Big[u \\cdot v\\Big]_a^b - \\int_a^b v\\,du',
      },
    ],
    units:
      "$a, b \\in \\mathbb{R}$ là hai cận tích phân; $F'(x) = f(x)$ liên tục trên $[a; b]$; $C \\in \\mathbb{R}$ là hằng số nguyên hàm.",
    trap:
      'Quên giá trị tuyệt đối trong $\\ln|x|$ khi cận âm; quên hệ số $\\frac{1}{a}$ với hàm hợp bậc nhất; đổi biến $t = u(x)$ nhưng quên ĐỔI CẬN tích phân.',
  },
  {
    id: 'fm-t3',
    subject: 'Toán học',
    topic: 'Ứng dụng Tích phân',
    name: 'Diện tích hình phẳng & Thể tích khối tròn xoay',
    formula:
      'S = ∫_a^b |f(x) - g(x)| dx | V_Ox = π ∫_a^b [f(x)]² dx | V_vật thể = ∫_a^b S(x) dx',
    entries: [
      {
        label: 'Diện tích hình phẳng giới hạn bởi hai đồ thị $y = f(x)$ và $y = g(x)$:',
        latex: 'S = \\int_a^b |f(x) - g(x)|\\,dx',
      },
      {
        label: 'Quay quanh trục $Ox$:',
        latex: 'V_{Ox} = \\pi \\int_a^b [f(x)]^2\\,dx',
      },
      {
        label: 'Cắt bởi mặt phẳng $\\perp Ox$ có thiết diện $S(x)$:',
        latex: 'V_{\\text{vật thể}} = \\int_a^b S(x)\\,dx',
      },
    ],
    units:
      '$S$: đơn vị diện tích (đvdt); $V$: đơn vị thể tích (đvtt); $a < b$ là hoành độ giao điểm hoặc hai cận đề bài cho.',
    trap:
      'Quên $\\pi$ trong $V_{Ox} = \\pi \\int_a^b [f(x)]^2\\,dx$ nhưng lại THÊM NHẦM $\\pi$ vào công thức thiết diện $V = \\int_a^b S(x)\\,dx$! Khi xoay miền giữa 2 đồ thị cùng phía $Ox$ phải dùng $\\pi \\int_a^b |f^2(x) - g^2(x)|\\,dx$, KHÔNG phải $\\pi \\int_a^b (f(x) - g(x))^2\\,dx$.',
  },
  {
    id: 'fm-t4',
    subject: 'Toán học',
    topic: 'Hệ tọa độ Oxyz',
    name: 'Khoảng cách, Góc & Phương trình Mặt cầu trong Oxyz',
    formula:
      'd(M,(P)) = |Ax_0 + By_0 + Cz_0 + D|/√(A² + B² + C²) | sin(d,(P)) = |u·n|/(|u||n|) | cos((P),(Q)) = |n_1·n_2|/(|n_1||n_2|) | (x-a)²+(y-b)²+(z-c)²=R²',
    entries: [
      {
        label: 'Khoảng cách từ điểm $M(x_0; y_0; z_0)$ đến mặt phẳng $(P): Ax + By + Cz + D = 0$:',
        latex: 'd\\big(M, (P)\\big) = \\frac{|Ax_0 + By_0 + Cz_0 + D|}{\\sqrt{A^2 + B^2 + C^2}}',
      },
      {
        label: 'Góc giữa đường thẳng $d$ với mặt phẳng $(P)$ và góc giữa hai mặt phẳng:',
        latex: '\\sin\\big(d, (P)\\big) = \\frac{|\\vec{u} \\cdot \\vec{n}|}{|\\vec{u}| \\cdot |\\vec{n}|}, \\qquad \\cos\\big((P), (Q)\\big) = \\frac{|\\vec{n}_1 \\cdot \\vec{n}_2|}{|\\vec{n}_1| \\cdot |\\vec{n}_2|}',
      },
      {
        label: 'Phương trình mặt cầu $(S)$ tâm $I(a; b; c)$, bán kính $R$:',
        latex: '(x - a)^2 + (y - b)^2 + (z - c)^2 = R^2 \\quad \\Longrightarrow \\quad R = \\sqrt{a^2 + b^2 + c^2 - d}',
      },
    ],
    units:
      '$M(x_0; y_0; z_0)$; $\\vec{n}(A; B; C)$ là VTPT mặt phẳng $(P)$; $\\vec{u}$ là VTCP đường thẳng $d$; tâm mặt cầu $I(a; b; c)$, bán kính $R > 0$.',
    trap:
      'Cùng loại (đường–đường, mặt–mặt) dùng $\\cos$; khác loại (đường–mặt) dùng $\\sin$! Khi tính khoảng cách 2 mặt phẳng song song phải quy đồng bộ hệ số $(A; B; C)$ giống hệt nhau trước.',
  },
  {
    id: 'fm-t5',
    subject: 'Toán học',
    topic: 'Xác suất có điều kiện',
    name: 'Xác suất có điều kiện & Công thức nhân xác suất',
    formula:
      'P(A|B) = P(A ∩ B)/P(B) | P(A ∩ B) = P(B)·P(A|B) = P(A)·P(B|A) | Độc lập: P(A ∩ B) = P(A)·P(B)',
    entries: [
      {
        label: 'Định nghĩa xác suất có điều kiện (với $P(B) > 0$):',
        latex: 'P(A \\mid B) = \\frac{P(A \\cap B)}{P(B)}',
      },
      {
        label: 'Công thức nhân xác suất tổng quát:',
        latex: 'P(A \\cap B) = P(B) \\cdot P(A \\mid B) = P(A) \\cdot P(B \\mid A)',
      },
      {
        label: 'Điều kiện hai biến cố $A, B$ độc lập:',
        latex: 'A, B \\text{ độc lập} \\iff P(A \\mid B) = P(A) \\iff P(A \\cap B) = P(A) \\cdot P(B)',
      },
    ],
    units:
      '$0 \\le P(\\cdot) \\le 1$ (hoặc $0\\% - 100\\%$); $P(A \\mid B)$ là xác suất xảy ra biến cố $A$ khi biết biến cố $B$ đã xảy ra.',
    trap:
      'Nhầm lẫn chiều điều kiện $P(A \\mid B)$ với $P(B \\mid A)$; hoặc dùng sai công thức độc lập $P(A \\cap B) = P(A) \\cdot P(B)$ trong bài toán rút KHÔNG hoàn lại.',
  },
  {
    id: 'fm-t6',
    subject: 'Toán học',
    topic: 'Công thức Bayes',
    name: 'Công thức Xác suất toàn phần & Định lý Bayes (Y khoa)',
    formula:
      'P(A) = P(B)P(A|B) + P(B̄)P(A|B̄) | P(B|A) = [P(B)P(A|B)] / [P(B)P(A|B) + P(B̄)P(A|B̄)]',
    entries: [
      {
        label: 'Công thức Xác suất toàn phần:',
        latex: 'P(A) = P(B) \\cdot P(A \\mid B) + P(\\overline{B}) \\cdot P(A \\mid \\overline{B})',
      },
      {
        label: 'Định lý Bayes (tính xác suất hậu nghiệm):',
        latex: 'P(B \\mid A) = \\frac{P(B) \\cdot P(A \\mid B)}{P(B) \\cdot P(A \\mid B) + P(\\overline{B}) \\cdot P(A \\mid \\overline{B})}',
      },
    ],
    units:
      '$P(B)$: tỷ lệ mắc bệnh nền (Prevalence); $P(+ \\mid B)$: Độ nhạy (Sensitivity); $P(- \\mid \\overline{B})$: Độ đặc hiệu (Specificity) $\\Rightarrow$ Dương tính giả $P(+ \\mid \\overline{B}) = 1 - \\text{Độ đặc hiệu}$.',
    trap:
      'Đề cho Độ đặc hiệu $95\\%$ nghĩa là Dương tính giả $P(+ \\mid \\overline{B}) = 5\\%$ (KHÔNG thay $95\\%$ vào nhánh dương tính giả!). Với bệnh hiếm ($1\\%$), người test dương tính vẫn có thể có xác suất mắc bệnh thực dưới $50\\%$.',
  },

  // ===================== HÓA HỌC (LỚP 12) =====================
  {
    id: 'fm-h1',
    subject: 'Hóa học',
    topic: 'Cân bằng pH dung dịch',
    name: 'Thang pH, pOH & Tích số ion của nước (25°C)',
    formula:
      'pH = -lg[H+] | pOH = -lg[OH-] | K_w = [H+][OH-] = 10^-14 | pH + pOH = 14 | C_1 V_1 = C_2 V_2',
    entries: [
      {
        label: 'Định nghĩa thang đo $\\text{pH}$ và $\\text{pOH}$:',
        latex: '\\text{pH} = -\\lg[\\text{H}^+], \\qquad \\text{pOH} = -\\lg[\\text{OH}^-]',
      },
      {
        label: 'Tích số ion của nước ở $25^\\circ\\text{C}$:',
        latex: 'K_w = [\\text{H}^+] \\cdot [\\text{OH}^-] = 10^{-14} \\quad \\Longrightarrow \\quad \\text{pH} + \\text{pOH} = 14',
      },
      {
        label: 'Đổi ngược nồng độ và công thức pha loãng:',
        latex: '[\\text{H}^+] = 10^{-\\text{pH}} \\; (\\text{M}), \\qquad C_1 V_1 = C_2 V_2',
      },
    ],
    units:
      '$[\\text{H}^+], [\\text{OH}^-]$: nồng độ mol/L ($\\text{M}$); ở $25^\\circ\\text{C}$: $\\text{pH} < 7$ (môi trường axit), $\\text{pH} = 7$ (trung tính), $\\text{pH} > 7$ (môi trường bazơ).',
    trap:
      'Với $\\text{H}_2\\text{SO}_4$ hoặc $\\text{Ba(OH)}_2$ loãng nhớ nhân hệ số $2$ ($2\\text{H}^+$ / $2\\text{OH}^-$). Với axit yếu ($\\text{CH}_3\\text{COOH}$) thì $[\\text{H}^+] < C_{\\text{axit}}$ nên không được lấy $-\\lg(C_{\\text{axit}})$. Dung dịch $\\text{HCl } 10^{-8}\\text{ M}$ có $\\text{pH} \\approx 6{,}98$ (không phải $8$!).',
  },
  {
    id: 'fm-h2',
    subject: 'Hóa học',
    topic: 'Dung dịch đệm & Chuẩn độ',
    name: 'Dung dịch đệm (Henderson–Hasselbalch) & Điểm tương đương',
    formula:
      'pH = pK_a + lg([A-]/[HA]) | Nửa điểm tương đương: pH = pK_a | Điểm tương đương: C_a V_a = C_b V_b',
    entries: [
      {
        label: 'Phương trình Henderson–Hasselbalch cho dung dịch đệm:',
        latex: '\\text{pH} = \\text{p}K_a + \\lg\\frac{[\\text{A}^-]}{[\\text{HA}]} \\qquad (\\text{p}K_a = -\\lg K_a)',
      },
      {
        label: 'Tại nửa điểm tương đương ($V = \\frac{1}{2} V_{\\text{tđ}}$):',
        latex: '[\\text{A}^-] = [\\text{HA}] \\quad \\Longrightarrow \\quad \\text{pH} = \\text{p}K_a',
      },
      {
        label: 'Tại điểm tương đương chuẩn độ đơn chức:',
        latex: 'C_a \\cdot V_a = C_b \\cdot V_b',
      },
    ],
    units:
      '$K_a$: hằng số cân bằng axit; $[\\text{A}^-], [\\text{HA}]$: nồng độ bazơ liên hợp và axit yếu ($\\text{mol/L}$); $V_a, V_b$: thể tích ($\\text{mL}$ hoặc $\\text{L}$).',
    trap:
      'Chuẩn độ axit yếu ($\\text{CH}_3\\text{COOH}$) bằng bazơ mạnh ($\\text{NaOH}$) cho điểm tương đương có $\\text{pH} > 7$ ($\\approx 8{,}72$ do ion $\\text{CH}_3\\text{COO}^-$ thủy phân) $\\to$ phải chọn chỉ thị Phenolphthalein ($8{,}2 - 10$), không dùng Methyl da cam.',
  },
  {
    id: 'fm-h3',
    subject: 'Hóa học',
    topic: 'Pin điện hóa',
    name: 'Sức điện động chuẩn Pin điện hóa & Quy tắc An-Ox / Red-Cat',
    formula:
      'E°_pin = E°_cathode(+) - E°_anode(-) | Pin Zn-Cu: E°_pin = 1,10 V | Δ_r G° = -n F E°_pin',
    entries: [
      {
        label: 'Sức điện động chuẩn của Pin điện hóa (cặp có thế lớn hơn trừ nhỏ hơn):',
        latex: 'E^\\circ_{\\text{pin}} = E^\\circ_{\\text{cathode}(+)} - E^\\circ_{\\text{anode}(-)}',
      },
      {
        label: 'Ví dụ chuẩn Pin Daniell $\\text{Zn} - \\text{Cu}$:',
        latex: 'E^\\circ_{\\text{pin}} = E^\\circ(\\text{Cu}^{2+}/\\text{Cu}) - E^\\circ(\\text{Zn}^{2+}/\\text{Zn}) = (+0{,}34) - (-0{,}76) = 1{,}10\\text{ V}',
      },
      {
        label: 'Liên hệ năng lượng tự do Gibbs (tự diễn biến khi $E^\\circ_{\\text{pin}} > 0$):',
        latex: '\\Delta_r G^\\circ = -n \\cdot F \\cdot E^\\circ_{\\text{pin}}',
      },
    ],
    units:
      '$E^\\circ$: Volt ($\\text{V}$) ở điều kiện chuẩn ($25^\\circ\\text{C}, 1\\text{ M}, 1\\text{ bar}$); $n$: số mol electron trao đổi; $F = 96\\,500\\text{ C/mol}$.',
    trap:
      'KHÔNG NHÂN hệ số cân bằng phương trình vào giá trị thế điện cực chuẩn $E^\\circ$! Trong pin Galvani: Anode là cực ÂM ($-$, oxi hóa), Cathode là cực DƯƠNG ($+$, khử). Trong cầu muối, anion chạy về Anode.',
  },
  {
    id: 'fm-h4',
    subject: 'Hóa học',
    topic: 'Điện phân & Định luật Faraday',
    name: 'Định luật Faraday & Thứ tự điện phân dung dịch',
    formula:
      'm = (A·I·t)/(n·F) | n_e = (I·t)/F | F = 96500 C/mol | Cathode (-): Ag+ > Fe3+ > Cu2+ > H+ > H2O',
    entries: [
      {
        label: 'Định luật Faraday (khối lượng chất thoát ra ở điện cực & số mol electron):',
        latex: 'm = \\frac{A \\cdot I \\cdot t}{n \\cdot F}, \\qquad n_e = \\frac{I \\cdot t}{F} \\quad (F = 96\\,500\\text{ C/mol})',
      },
      {
        label: 'Thứ tự khử tại Cathode ($-$) — ưu tiên ion có $E^\\circ$ lớn hơn:',
        latex: '\\text{Ag}^+ > \\text{Fe}^{3+} > \\text{Cu}^{2+} > \\text{H}^+ > \\text{H}_2\\text{O}',
      },
      {
        label: 'Thứ tự oxi hóa tại Anode ($+$ điện cực trơ) — $\\text{SO}_4^{2-}, \\text{NO}_3^-$ không bị điện phân:',
        latex: '\\text{I}^- > \\text{Br}^- > \\text{Cl}^- > \\text{H}_2\\text{O}',
      },
    ],
    units:
      '$m$: khối lượng kim loại/khí thu được ($\\text{g}$); $A$: khối lượng mol ($\\text{g/mol}$); $I$: cường độ dòng điện ($\\text{A}$); $t$: thời gian (GIÂY); $n$: số $e$ trao đổi.',
    trap:
      'Quên đổi thời gian $t$ từ phút/giờ sang GIÂY! Dấu cực BÌNH ĐIỆN PHÂN ngược với pin: Anode là cực DƯƠNG ($+$, oxi hóa), Cathode là cực ÂM ($-$, khử). Điện phân $\\text{CuSO}_4$ điện cực trơ làm $\\text{pH}$ dung dịch GIẢM.',
  },
  {
    id: 'fm-h5',
    subject: 'Hóa học',
    topic: 'Ester – Lipid',
    name: 'Ester đơn chức, Xà phòng hóa & Bảo toàn khối lượng',
    formula:
      'C_n H_2n O_2 (n >= 2) | n_CO2 = n_H2O | RCOOR\' + NaOH -> RCOONa + R\'OH | (RCOO)_3 C_3 H_5 + 3NaOH -> 3RCOONa + C_3 H_5(OH)_3',
    entries: [
      {
        label: 'Ester no, đơn chức, mạch hở (đốt cháy cho $n_{\\text{CO}_2} = n_{\\text{H}_2\\text{O}}$):',
        latex: '\\text{C}_n\\text{H}_{2n}\\text{O}_2 \\; (n \\ge 2) \\quad \\Longrightarrow \\quad n_{\\text{CO}_2} = n_{\\text{H}_2\\text{O}}',
      },
      {
        label: 'Phản ứng xà phòng hóa (một chiều, đun nóng):',
        latex: "\\text{RCOOR}' + \\text{NaOH} \\xrightarrow{\\;t^\\circ\\;} \\text{RCOONa} + \\text{R}'\\text{OH}",
      },
      {
        label: 'Thủy phân chất béo (triglyceride) trong môi trường kiềm:',
        latex: '(\\text{RCOO})_3\\text{C}_3\\text{H}_5 + 3\\text{NaOH} \\xrightarrow{\\;t^\\circ\\;} 3\\text{RCOONa} + \\text{C}_3\\text{H}_5(\\text{OH})_3',
      },
    ],
    units:
      '$n$: số mol ($\\text{mol}$); $M_{\\text{glycerol}} = 92\\text{ g/mol}$; BTKL: $m_{\\text{ester}} + m_{\\text{NaOH}} = m_{\\text{muối}} + m_{\\text{ancol}}$ ($+\\,m_{\\text{H}_2\\text{O}}$ nếu là ester của phenol).',
    trap:
      'Ester của PHENOL ($\\text{RCOOC}_6\\text{H}_5$) tác dụng $\\text{NaOH}$ tỉ lệ $1 : 2$ tạo $2$ muối $+\\,1\\,\\text{H}_2\\text{O}$ (không ra ancol!). Ester vinyl ($\\text{RCOOCH=CH}_2$) thủy phân tạo ALDEHYDE ($\\text{R}^{\\prime}\\text{CHO}$), không tạo ancol không no.',
  },
  {
    id: 'fm-h6',
    subject: 'Hóa học',
    topic: 'Amino acid & Peptide',
    name: 'Liên kết Peptide, Phân tử khối & Phản ứng màu Biuret',
    formula:
      'Số liên kết peptit = n - 1 | M_peptit = ΣM(α-aa) - 18(n - 1) | M_Gly=75, M_Ala=89, M_Val=117, M_Lys=146, M_Glu=147',
    entries: [
      {
        label: 'Số liên kết peptide và phân tử khối $n$-peptide mạch hở:',
        latex: 'M_{\\text{peptit}} = \\sum M_{\\alpha\\text{-aa}} - 18(n - 1), \\qquad \\text{Số liên kết peptit} = n - 1',
      },
      {
        label: 'Phản ứng thủy phân hoàn toàn $n$-peptide:',
        latex: 'n\\text{-peptit} + (n - 1)\\text{H}_2\\text{O} \\xrightarrow{\\;\\text{H}^+\\text{ / OH}^-\\;} n\\,\\alpha\\text{-amino acid}',
      },
      {
        label: 'Phân tử khối 5 $\\alpha$-amino acid thường gặp nhất:',
        latex: 'M_{\\text{Gly}} = 75, \\; M_{\\text{Ala}} = 89, \\; M_{\\text{Val}} = 117, \\; M_{\\text{Lys}} = 146, \\; M_{\\text{Glu}} = 147',
      },
    ],
    units:
      '$M$: khối lượng mol ($\\text{g/mol}$); $n$: số mắt xích $\\alpha$-amino acid trong mạch peptide.',
    trap:
      'DIPEPTIT (chỉ có $1$ liên kết peptit) KHÔNG có phản ứng màu Biuret với $\\text{Cu(OH)}_2/\\text{OH}^-$! Phức màu tím đặc trưng chỉ xuất hiện từ TRIPEPTIT ($\\ge 2$ liên kết peptit) trở lên.',
  },

  // ===================== SINH HỌC (LỚP 12) =====================
  {
    id: 'fm-s1',
    subject: 'Sinh học',
    topic: 'Cơ chế di truyền phân tử',
    name: 'Chiều dài DNA, Liên kết Hydro & Số Amino acid dịch mã',
    formula:
      'N = 2A + 2G | L = (N/2)·3,4 Å | M = 300·N | H = 2A + 3G | Nhân đôi k lần: 2^k | Số aa hoàn chỉnh = rN/3 - 2',
    entries: [
      {
        label: 'Tổng số nucleotide, chiều dài $L$ và số liên kết hydrogen $H$ của DNA:',
        latex: 'N = 2A + 2G, \\qquad L = \\frac{N}{2} \\cdot 3{,}4\\text{ \\AA}, \\qquad H = 2A + 3G',
      },
      {
        label: 'Nhân đôi DNA $k$ lần (số DNA con và số DNA hoàn toàn mới):',
        latex: '\\text{DNA con} = 2^k, \\qquad \\text{DNA hoàn toàn mới} = 2^k - 2',
      },
      {
        label: 'Số amino acid môi trường cung cấp và trong chuỗi polypeptide hoàn chỉnh:',
        latex: '\\text{aa}_{\\text{mtcc}} = \\frac{rN}{3} - 1, \\qquad \\text{aa}_{\\text{hoàn chỉnh}} = \\frac{rN}{3} - 2',
      },
    ],
    units:
      '$N$: tổng số nucleotide ($M = 300N\\text{ đvC}$); $L$: chiều dài ($1\\,\\mu\\text{m} = 10^4\\text{ \\AA} = 10^3\\text{ nm}$); $rN = \\frac{N}{2}$: số ribonucleotide mRNA.',
    trap:
      'Nhầm số aa môi trường cung cấp ($\\frac{rN}{3} - 1$, trừ bộ ba kết thúc) với số aa trong chuỗi polypeptide hoàn chỉnh ($\\frac{rN}{3} - 2$, cắt bỏ thêm Met mở đầu). DNA polymerase chỉ tổng hợp mạch mới theo chiều $5\' \\to 3\'$.',
  },
  {
    id: 'fm-s2',
    subject: 'Sinh học',
    topic: 'Điều hòa biểu hiện gen',
    name: 'Cấu trúc Operon Lac & Cơ chế Bật/Tắt ở vi khuẩn E. coli',
    formula:
      'Operon Lac = [ P — O — lacZ — lacY — lacA ] | Không Lactose: Protein ức chế bám O -> TẮT | Có Lactose: Allolactose bất hoạt protein ức chế -> BẬT',
    entries: [
      {
        label: 'Cấu trúc cụm gene Operon Lac (gen điều hòa $\\text{lacI}$ nằm NGOÀI operon):',
        latex: '\\text{Operon Lac} = \\big[\\; P \\;(\\text{Khởi động}) \\;\\text{—}\\; O \\;(\\text{Vận hành}) \\;\\text{—}\\; \\text{lacZ} \\;\\text{—}\\; \\text{lacY} \\;\\text{—}\\; \\text{lacA} \\;\\big]',
      },
      {
        label: 'Môi trường KHÔNG có Lactose:',
        latex: '\\text{Protein ức chế (từ lacI)} \\xrightarrow{\\text{bám vào } O} \\text{Chặn RNA pol} \\Longrightarrow \\textbf{TẮT}',
      },
      {
        label: 'Môi trường CÓ Lactose:',
        latex: '\\text{Allolactose} \\xrightarrow{\\text{bất hoạt protein ức chế}} \\text{RNA pol trượt qua } O \\Longrightarrow \\textbf{BẬT}',
      },
    ],
    units:
      '$\\text{lacZ}, \\text{lacY}, \\text{lacA}$ cùng nằm trên $1$ phân tử mRNA chung nên luôn có số lần phiên mã bằng nhau.',
    trap:
      'Gen điều hòa $\\text{lacI}$ KHÔNG nằm trong cấu trúc Operon Lac và luôn phiên mã kể cả khi có hay không có lactose! Đột biến hỏng $P \\Rightarrow$ TẮT vĩnh viễn; đột biến hỏng $O$ hoặc $\\text{lacI} \\Rightarrow$ BẬT vĩnh viễn.',
  },
  {
    id: 'fm-s3',
    subject: 'Sinh học',
    topic: 'Liên kết & Hoán vị gen',
    name: 'Tần số hoán vị gen (f) & Công thức tỷ lệ kiểu hình',
    formula:
      'Giao tử liên kết = (1 - f)/2 | Giao tử hoán vị = f/2 | 0% < f <= 50% | %A-B- = 50% + %aabb',
    entries: [
      {
        label: 'Tỷ lệ mỗi loại giao tử liên kết và giao tử hoán vị (điều kiện $0\\% < f \\le 50\\%$):',
        latex: '\\text{Giao tử liên kết} = \\frac{1 - f}{2}, \\qquad \\text{Giao tử hoán vị} = \\frac{f}{2}',
      },
      {
        label: 'Công thức giải nhanh phép lai dị hợp 2 cặp ($\\frac{AB}{ab} \\times \\frac{AB}{ab}$):',
        latex: '\\%(\\text{A-B-}) = 50\\% + \\%(\\text{aabb}), \\qquad \\%(\\text{A-bb}) = \\%(\\text{aaB-}) = 25\\% - \\%(\\text{aabb})',
      },
    ],
    units:
      '$f$: tần số hoán vị gen (đơn vị $\\%$ hoặc $\\text{cM}$, với $1\\text{ cM} = 1\\%$); $\\%(\\text{aabb}) = x \\cdot y$ (tích tần số giao tử $ab$ của bố và mẹ).',
    trap:
      'Tần số hoán vị gen KHÔNG BAO GIỜ vượt quá $50\\%$! Ở ruồi giấm, hoán vị gen chỉ xảy ra ở giới cái ($XX$), giới đực ($XY$) liên kết gen hoàn toàn ($f = 0$). Lai phân tích cho 4 kiểu hình thì $f = \\text{TỔNG } 2 \\text{ kiểu hình nhỏ}$.',
  },
  {
    id: 'fm-s4',
    subject: 'Sinh học',
    topic: 'Di truyền quần thể',
    name: 'Định luật Hardy–Weinberg & Quần thể tự thụ phấn',
    formula:
      'p(A) = d + h/2 | q(a) = r + h/2 | p² AA + 2pq Aa + q² aa = 1 | Tự thụ phấn n thế hệ: Aa_n = h / 2^n',
    entries: [
      {
        label: 'Tính tần số alen từ cấu trúc di truyền ban đầu $d\\,\\text{AA} + h\\,\\text{Aa} + r\\,\\text{aa} = 1$:',
        latex: 'p(A) = d + \\frac{h}{2}, \\qquad q(a) = r + \\frac{h}{2} \\qquad (p + q = 1)',
      },
      {
        label: 'Trạng thái cân bằng Hardy–Weinberg (kiểm tra nhanh: $\\sqrt{d} + \\sqrt{r} = 1$):',
        latex: 'p^2\\,\\text{AA} + 2pq\\,\\text{Aa} + q^2\\,\\text{aa} = 1',
      },
      {
        label: 'Quần thể tự thụ phấn qua $n$ thế hệ (tần số alen $p, q$ không đổi):',
        latex: '\\text{Aa}_n = \\frac{h}{2^n}',
      },
    ],
    units:
      '$p, q \\in [0; 1]$ là tần số alen $A$ và $a$; $d, h, r$ là tỷ lệ 3 kiểu gen ($d + h + r = 1$).',
    trap:
      'Chỉ được lấy căn bậc hai $q = \\sqrt{\\text{tỷ lệ aa}}$ khi quần thể ĐANG CÂN BẰNG Hardy–Weinberg! Xác suất $1$ người BÌNH THƯỜNG mang alen bệnh $\\text{Aa}$ là $\\frac{2pq}{p^2 + 2pq} = \\frac{2q}{1 + q}$, KHÔNG phải $2pq$!',
  },
  {
    id: 'fm-s5',
    subject: 'Sinh học',
    topic: 'Đột biến NST & Đa bội',
    name: 'Giao tử Thể tứ bội (4n) & Thể ba (2n + 1)',
    formula:
      'AAaa -> 1/6 AA : 4/6 Aa : 1/6 aa | AAAa -> 1/2 AA : 1/2 Aa | AAa -> 1/6 AA : 2/6 Aa : 2/6 A : 1/6 a',
    entries: [
      {
        label: 'Thể tứ bội $\\text{AAaa}$ giảm phân (Quy tắc hình chữ nhật):',
        latex: '\\text{AAaa} \\longrightarrow \\frac{1}{6}\\text{AA} : \\frac{4}{6}\\text{Aa} : \\frac{1}{6}\\text{aa}',
      },
      {
        label: 'Thể tứ bội lệch $\\text{AAAa}$ và $\\text{Aaaa}$:',
        latex: '\\text{AAAa} \\longrightarrow \\frac{1}{2}\\text{AA} : \\frac{1}{2}\\text{Aa}, \\qquad \\text{Aaaa} \\longrightarrow \\frac{1}{2}\\text{Aa} : \\frac{1}{2}\\text{aa}',
      },
      {
        label: 'Thể ba nhiễm $\\text{AAa}$ giảm phân (Quy tắc tam giác):',
        latex: '\\text{AAa} \\longrightarrow \\frac{1}{6}\\text{AA} : \\frac{2}{6}\\text{Aa} : \\frac{2}{6}\\text{A} : \\frac{1}{6}\\text{a}',
      },
    ],
    units:
      'Tỷ lệ giao tử $2n$ (từ thể tứ bội) hoặc giao tử $(n,\\; n+1)$ từ thể ba nhiễm; tỷ lệ kiểu hình lặn $=$ tích giao tử lặn bố $\\times$ mẹ.',
    trap:
      'Phép lai $\\text{AAaa} \\times \\text{AAaa}$ cho tỷ lệ lặn $\\text{aaaa} = \\frac{1}{6} \\times \\frac{1}{6} = \\frac{1}{36} \\Rightarrow$ tỷ lệ kiểu hình trội : lặn $= 35 : 1$ (rất dễ nhầm thành $3 : 1$!). Khi hạt phấn $(n+1)$ bất thụ, phải loại nó và chuẩn hóa lại mẫu số.',
  },
  {
    id: 'fm-s6',
    subject: 'Sinh học',
    topic: 'Sinh lý Người (Nephron & Synapse)',
    name: 'Điện thế hoạt động Synapse & Chỉ số lọc Nephron thận',
    formula:
      'Điện thế nghỉ -70 mV -> Ngưỡng -55 mV -> Khử cực +30 mV (Na+ vào) -> Tái phân cực -70 mV (K+ ra) | Dịch lọc cầu thận ~180 L/ngày -> Nước tiểu ~1,5 L/ngày',
    entries: [
      {
        label: 'Chu trình điện thế hoạt động (Khử cực: kênh $\\text{Na}^+$ mở, $\\text{Na}^+$ đi VÀO):',
        latex: '-70\\text{ mV (Nghỉ)} \\longrightarrow -55\\text{ mV (Ngưỡng)} \\longrightarrow +30\\text{ mV (Khử cực)}',
      },
      {
        label: 'Tái phân cực & Tăng phân cực (kênh $\\text{K}^+$ mở, $\\text{K}^+$ đi RA):',
        latex: '+30\\text{ mV} \\xrightarrow{\\;\\text{K}^+ \\text{ ra}\\;} -70\\text{ mV} \\longrightarrow -80\\text{ mV (Tăng phân cực)}',
      },
      {
        label: 'Chu trình lọc tạo nước tiểu ở Nephron (tái hấp thu $100\\%$ Glucose tại ống lượn gần):',
        latex: '\\text{Dịch lọc } (\\approx 180\\text{ L/ngày}) \\xrightarrow{\\;\\text{Tái hấp thu } 99\\%\\;} \\text{Nước tiểu } (\\approx 1{,}5\\text{ L/ngày})',
      },
    ],
    units:
      'Điện thế màng: milivolt ($\\text{mV}$); lưu lượng lọc cầu thận ($\\text{GFR}$): $\\approx 125\\text{ mL/phút}$ ($\\approx 180\\text{ L/ngày}$); hormone $\\text{ADH}$ tăng tái hấp thu $\\text{H}_2\\text{O}$ ở ống góp.',
    trap:
      'Nhầm chiều khuếch tán ion: Khử cực là $\\text{Na}^+$ đi VÀO trong tế bào, Tái phân cực là $\\text{K}^+$ đi RA ngoài! Xung thần kinh qua Synapse hóa học chỉ truyền $1$ CHIỀU (màng trước $\\to$ màng sau). Dịch lọc cầu thận không có protein lớn và hồng cầu.',
  },
];
