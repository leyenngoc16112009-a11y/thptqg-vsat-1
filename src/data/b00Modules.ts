import type { B00Subject, MemoryHack, MicroLesson } from '../types/b00';

export const DEFAULT_MICRO_LESSONS: MicroLesson[] = [
  // TOÁN HỌC
  {
    id: 'micro-toan-1',
    subject: 'Toán học',
    topic: 'Ứng dụng đạo hàm: Đơn điệu & Cực trị',
    title: 'Đơn điệu, Cực trị & Bẫy nghiệm kép đạo hàm',
    duration: '6 phút',
    essence:
      'Hàm số đồng biến trên khoảng K khi y′ ≥ 0 trên K và y′ = 0 chỉ tại hữu hạn điểm. Điểm x₀ là điểm cực trị chỉ khi y′ đổi dấu khi đi qua x₀ (nghiệm bội lẻ).',
    formulaCore: 'y = ax³ + bx² + cx + d có 2 cực trị ⇔ Δ′(y′) = b² − 3ac > 0',
    quickExample:
      'y = x³ − 3x² + 2 ⇒ y′ = 3x² − 6x = 0 ⇔ x = 0 (CĐ, y = 2), x = 2 (CT, y = −2).',
    examTrap:
      'Nghiệm bội chẵn (vd: (x − 1)²) làm y′ = 0 nhưng KHÔNG đổi dấu nên KHÔNG phải điểm cực trị; không bao giờ dùng dấu hợp ∪ giữa các khoảng đơn điệu!',
    clozeKeywords: ['hữu hạn điểm', 'đổi dấu', 'b² − 3ac > 0', 'nghiệm bội chẵn'],
  },
  {
    id: 'micro-toan-2',
    subject: 'Toán học',
    topic: 'Ứng dụng tích phân: Diện tích & Thể tích',
    title: 'Tích phân diện tích hình phẳng & Tròn xoay Ox',
    duration: '7 phút',
    essence:
      'Diện tích hình phẳng giới hạn bởi 2 đường cong lấy trị tuyệt đối hiệu tung độ; thể tích khối tròn xoay quanh trục Ox có hệ số π và bình phương tung độ.',
    formulaCore: 'S = ∫[a→b] |f(x) − g(x)| dx  |  V_Ox = π·∫[a→b] [f(x)]² dx',
    quickExample:
      'Hình phẳng giới hạn bởi y = x² và y = 2x có giao điểm 0 và 2 ⇒ S = ∫[0→2] (2x − x²) dx = 4/3.',
    examTrap:
      'Dễ nhầm giữa thể tích thiết diện S(x) (KHÔNG có π, KHÔNG bình phương) với thể tích tròn xoay Ox (CÓ π và CÓ bình phương).',
    clozeKeywords: ['trị tuyệt đối', 'hệ số π', 'bình phương', 'thiết diện S(x)'],
  },
  {
    id: 'micro-toan-3',
    subject: 'Toán học',
    topic: 'Hệ tọa độ Oxyz: Góc & Khoảng cách',
    title: 'Góc & Khoảng cách trong không gian Oxyz',
    duration: '6 phút',
    essence:
      'Mọi bài toán góc giữa đường–đường, mặt–mặt, đường–mặt đều quy về tích vô hướng của cặp vectơ chỉ phương/pháp tuyến và lấy trị tuyệt đối ở tử số.',
    formulaCore:
      'd(M,(P)) = |Ax₀+By₀+Cz₀+D| / √(A²+B²+C²)  |  sin(d,(P)) = |u·n| / (|u|·|n|)',
    quickExample:
      'Tâm I(1; −2; 3) đến (P): 2x − y + 2z − 1 = 0 có d = |2 + 2 + 6 − 1| / 3 = 3.',
    examTrap:
      'Cùng loại (đường–đường, mặt–mặt) dùng COS; khác loại (đường–mặt) dùng SIN. Quên trị tuyệt đối có thể ra góc tù!',
    clozeKeywords: ['tích vô hướng', 'trị tuyệt đối', 'dùng COS', 'dùng SIN'],
  },
  {
    id: 'micro-toan-4',
    subject: 'Toán học',
    topic: 'Xác suất có điều kiện & Công thức Bayes',
    title: 'Sơ đồ cây 2 nhánh & Công thức Bayes y khoa',
    duration: '8 phút',
    essence:
      'Công thức Bayes đảo chiều điều kiện từ P(A|B) sang P(B|A) bằng cách chia nhánh mục tiêu cho tổng xác suất toàn phần P(A).',
    formulaCore: 'P(B|A) = [P(B)·P(A|B)] / [P(B)·P(A|B) + P(B̄)·P(A|B̄)]',
    quickExample:
      'Bệnh hiếm 1%, độ nhạy 99%, dương tính giả 2% ⇒ P(B|+) = 0,0099 / 0,0297 = 33,3%.',
    examTrap:
      'Hay nhầm độ đặc hiệu P(−|B̄) với tỉ lệ dương tính giả P(+|B̄) = 1 − độ đặc hiệu.',
    clozeKeywords: ['đảo chiều điều kiện', 'xác suất toàn phần', 'độ đặc hiệu', 'dương tính giả'],
  },

  // HÓA HỌC
  {
    id: 'micro-hoa-1',
    subject: 'Hóa học',
    topic: 'Pin điện hóa & Thế điện cực chuẩn',
    title: 'Pin Galvani Zn–Cu, Cầu muối & Quy tắc An-Ox / Red-Cat',
    duration: '6 phút',
    essence:
      'Trong pin điện hóa, cặp có thế điện cực chuẩn E° nhỏ hơn là Anode (cực âm, bị oxi hóa); cặp có E° lớn hơn là Cathode (cực dương, xảy ra quá trình khử).',
    formulaCore: 'E°pin = E°(Cathode) − E°(Anode)  |  e⁻: Anode (−) → Cathode (+)',
    quickExample:
      'Pin Zn–Cu: E°pin = +0,34 − (−0,76) = 1,10 V. Anion Cl⁻ cầu muối chạy về cốc Zn.',
    examTrap:
      'Nhầm dấu điện cực giữa Pin Galvani (Anode âm) và Bình điện phân (Anode dương); quên chiều anion cầu muối về Anode.',
    clozeKeywords: ['Anode (cực âm)', 'Cathode (cực dương)', 'E°(Cathode) − E°(Anode)', 'cầu muối'],
  },
  {
    id: 'micro-hoa-2',
    subject: 'Hóa học',
    topic: 'Điện phân dung dịch & Định luật Faraday',
    title: 'Thứ tự điện phân dung dịch & Tính nhanh Faraday',
    duration: '7 phút',
    essence:
      'Tại Cathode (−) cation có tính oxi hóa mạnh hơn bị khử trước (Cu²⁺ > H⁺ > H₂O); tại Anode (+) trơ anion dễ nhường e bị oxi hóa trước (Cl⁻ > H₂O; SO₄²⁻ và NO₃⁻ không bị điện phân).',
    formulaCore: 'n(e) = I·t / 96500  |  m = (A·I·t) / (n·F)',
    quickExample:
      'Điện phân CuSO₄ với I = 5A, t = 1930s ⇒ n(e) = 0,1 mol ⇒ n(Cu) = 0,05 mol ⇒ m = 3,2 g.',
    examTrap:
      'Quên đổi thời gian t từ phút/giờ sang giây; hoặc quên chia n = 2 khi tính số mol Cu từ n(e).',
    clozeKeywords: ['Cathode (−)', 'Anode (+)', '96500', 'SO₄²⁻ và NO₃⁻'],
  },
  {
    id: 'micro-hoa-3',
    subject: 'Hóa học',
    topic: 'Ester – Lipid & Xà phòng hóa',
    title: 'Phá bẫy Ester Phenol (1:2) & Ester Vinyl tạo Aldehyde',
    duration: '6 phút',
    essence:
      'Ester thường thủy phân kiềm tỉ lệ 1:1 tạo muối + alcohol; riêng ester của phenol phản ứng NaOH tỉ lệ 1:2 tạo 2 muối + H₂O.',
    formulaCore: 'RCOOC₆H₅ + 2NaOH → RCOONa + C₆H₅ONa + H₂O',
    quickExample:
      '0,1 mol CH₃COOC₆H₅ cần 0,2 mol NaOH và sinh 0,1 mol H₂O (không tạo alcohol).',
    examTrap:
      'Đề cho C₈H₈O₂ + NaOH tỉ lệ 1:2: luôn kiểm tra đồng phân HCOOC₆H₄CH₃ vs CH₃COOC₆H₅ theo điều kiện tráng bạc hoặc phân tử khối muối.',
    clozeKeywords: ['tỉ lệ 1:2', '2 muối + H₂O', 'không tạo alcohol', 'Ester Vinyl'],
  },
  {
    id: 'micro-hoa-4',
    subject: 'Hóa học',
    topic: 'Chuẩn độ Axit–Bazơ & Dung dịch đệm pH',
    title: 'Đường cong chuẩn độ pH & Chọn chất chỉ thị chuẩn',
    duration: '7 phút',
    essence:
      'Khi chuẩn độ acid yếu CH₃COOH bằng NaOH, vùng nửa tương đương tạo hệ đệm có pH = pKa; tại điểm tương đương muối CH₃COONa thủy phân làm pH > 7.',
    formulaCore: 'pH = pKa + log([A⁻]/[HA])  |  C_a·V_a = C_b·V_b (đơn chức)',
    quickExample:
      'Chuẩn độ CH₃COOH (pKa = 4,76) bằng NaOH: điểm tương đương pH ≈ 8,7 ⇒ chọn Phenolphthalein (đổi màu 8,2–10).',
    examTrap:
      'Nhầm rằng mọi điểm tương đương đều có pH = 7 (chỉ đúng cho acid mạnh + base mạnh!).',
    clozeKeywords: ['pH = pKa', 'thủy phân', 'pH > 7', 'Phenolphthalein'],
  },

  // SINH HỌC
  {
    id: 'micro-sinh-1',
    subject: 'Sinh học',
    topic: 'Điều hòa biểu hiện gene (Operon Lac)',
    title: 'Cơ chế đóng/mở Operon Lac & 4 dạng đột biến kinh điển',
    duration: '6 phút',
    essence:
      'Operon Lac gồm P – O – lacZ, lacY, lacA (gene điều hòa lacI nằm NGOÀI operon). Allolactose bất hoạt protein ức chế giúp RNA polymerase trượt qua O để phiên mã.',
    formulaCore: 'Hỏng P → Tắt vĩnh viễn  |  Hỏng O hoặc lacI → Bật vĩnh viễn',
    quickExample:
      'Chủng E. coli tổng hợp lacZ liên tục dù không có lactose ⇒ đột biến mất chức năng tại O hoặc lacI.',
    examTrap:
      'Câu Đúng/Sai rất hay gài: "Gene điều hòa lacI nằm trong Operon Lac" → SAI! lacI nằm ngoài operon.',
    clozeKeywords: ['nằm NGOÀI operon', 'Allolactose', 'Hỏng P', 'Hỏng O hoặc lacI'],
  },
  {
    id: 'micro-sinh-2',
    subject: 'Sinh học',
    topic: 'Cơ chế phân tử DNA – Nhân đôi – Phiên mã',
    title: 'Chiều 5′→3′ bất biến & Công thức đếm nucleotide DNA',
    duration: '7 phút',
    essence:
      'DNA polymerase chỉ tổng hợp mạch mới theo chiều 5′→3′, do đó trên chạc chữ Y, mạch khuôn 3′→5′ tổng hợp liên tục còn mạch khuôn 5′→3′ tổng hợp gián đoạn (đoạn Okazaki).',
    formulaCore: 'N = 2L / 3,4  |  H = 2A + 3G  |  DNA sau k lần nhân đôi = 2ᵏ',
    quickExample:
      'DNA dài 5100 Å, A = 20% ⇒ N = 3000, A = 600, G = 900 ⇒ H = 3900 liên kết hydrogen.',
    examTrap:
      'Nhầm giữa số DNA con tạo ra (2ᵏ) và số DNA hoàn toàn mới từ nguyên liệu môi trường (2ᵏ − 2).',
    clozeKeywords: ['chiều 5′→3′', 'đoạn Okazaki', 'H = 2A + 3G', '2ᵏ − 2'],
  },
  {
    id: 'micro-sinh-3',
    subject: 'Sinh học',
    topic: 'Hoán vị gene & Hardy–Weinberg',
    title: 'Tính nhanh giao tử hoán vị (f/2) & Cân bằng quần thể',
    duration: '6 phút',
    essence:
      'Tần số hoán vị gene f không vượt quá 50%. Trong quần thể ngẫu phối đạt cân bằng Hardy–Weinberg, cấu trúc di truyền thỏa p² AA : 2pq Aa : q² aa.',
    formulaCore: 'Giao tử HV = f/2 ; LK = (1 − f)/2  |  p + q = 1 ; p² + 2pq + q² = 1',
    quickExample:
      'Quần thể cân bằng có 4% aa ⇒ q = 0,2; p = 0,8 ⇒ tỉ lệ dị hợp Aa = 2pq = 32%.',
    examTrap:
      'Nhầm kiểu gene dị hợp đều AB/ab với dị hợp chéo Ab/aB khi xác định đâu là giao tử hoán vị!',
    clozeKeywords: ['không vượt quá 50%', 'f/2', 'p² + 2pq + q² = 1', 'dị hợp chéo'],
  },
  {
    id: 'micro-sinh-4',
    subject: 'Sinh học',
    topic: 'Sinh lý thần kinh (Synapse) & Bài tiết (Nephron)',
    title: 'Điện thế hoạt động (−70 → +30 mV) & Cơ chế ADH ở Nephron',
    duration: '6 phút',
    essence:
      'Xung thần kinh qua synapse hóa học chỉ truyền 1 chiều từ màng trước sang màng sau nhờ chất trung gian hóa học. Ở thận, hormone ADH tăng tính thấm nước ở ống góp.',
    formulaCore: 'Khử cực/Đảo cực: Na⁺ vào  |  Tái phân cực: K⁺ ra  |  ADH ↑ → tái hấp thu H₂O ↑',
    quickExample:
      'Khi cơ thể mất nước, áp suất thẩm thấu máu tăng kích thích tiết ADH giúp nước tiểu cô đặc hơn.',
    examTrap:
      'Đảo ngược chiều ion Na⁺ và K⁺ trong đồ thị điện thế hoạt động, hoặc nhầm nơi sản xuất thụ thể chất trung gian ở màng trước synapse.',
    clozeKeywords: ['1 chiều', 'Na⁺ vào', 'K⁺ ra', 'hormone ADH'],
  },
];

export const DEFAULT_MEMORY_HACKS: MemoryHack[] = [
  {
    id: 'hack-1',
    title: 'Pin Galvani: An-Ox / Red-Cat',
    subject: 'Hóa học',
    rule: 'Anode = Oxi hóa (cực ÂM trong pin, E° nhỏ) | Cathode = Khử (cực DƯƠNG, E° lớn). Electron chạy theo bảng chữ cái: A → C!',
  },
  {
    id: 'hack-2',
    title: 'Góc trong Oxyz: Cùng COS – Khác SIN',
    subject: 'Toán học',
    rule: 'Đường–Đường hoặc Mặt–Mặt (cùng loại) dùng COS; Đường–Mặt (khác loại) dùng SIN. Luôn lấy trị tuyệt đối ở tử!',
  },
  {
    id: 'hack-3',
    title: 'Operon Lac: P-O-Z-Y-A (lacI đứng ngoài)',
    subject: 'Sinh học',
    rule: 'Hỏng P = Tắt vĩnh viễn (mất chỗ bám RNA pol). Hỏng O hoặc lacI = Bật vĩnh viễn (mất phanh hãm)!',
  },
  {
    id: 'hack-4',
    title: 'Ester Phenol tỉ lệ 1:2 với NaOH',
    subject: 'Hóa học',
    rule: 'Cứ thấy R-COO-C₆H₅ là nhân đôi số mol NaOH và tạo 2 muối + H₂O (không tạo alcohol)!',
  },
  {
    id: 'hack-5',
    title: 'Thể tích tròn xoay vs Thiết diện',
    subject: 'Toán học',
    rule: 'Thiết diện S(x): KHÔNG π, KHÔNG bình phương. Tròn xoay Ox: CÓ π và CÓ bình phương [f(x)]²!',
  },
  {
    id: 'hack-6',
    title: 'BPT Mũ–Log: Bé hơn 1 là Đảo Chiều',
    subject: 'Toán học',
    rule: 'Cơ số 0 < a < 1 luôn đảo dấu BPT. Logarit luôn kiểm tra điều kiện biểu thức > 0 trước tiên!',
  },
  {
    id: 'hack-7',
    title: 'Nước Br₂ phân biệt Glucose – Fructose',
    subject: 'Hóa học',
    rule: 'Cả hai đều tráng bạc & hòa tan Cu(OH)₂, nhưng CHỈ Glucose làm mất màu nước Bromine!',
  },
  {
    id: 'hack-8',
    title: 'Biuret: Từ 3 mắt xích trở lên (Tri-)',
    subject: 'Hóa học',
    rule: 'Dipeptide (1 liên kết peptide) KHÔNG có phản ứng màu tím Biuret; từ Tripeptide trở lên mới có!',
  },
  {
    id: 'hack-9',
    title: 'Nhân đôi DNA: Chiều 5′→3′ bất biến',
    subject: 'Sinh học',
    rule: 'DNA polymerase chỉ kéo dài mạch mới theo 5′→3′ ⇒ mạch khuôn 3′→5′ tổng hợp liên tục, 5′→3′ tổng hợp gián đoạn.',
  },
  {
    id: 'hack-10',
    title: 'Phả hệ 2/3: Cứ "khỏe mạnh" là bỏ aa',
    subject: 'Sinh học',
    rule: 'Bố mẹ bình thường sinh con bệnh (Aa × Aa) ⇒ con khác KHỎE MẠNH có xác suất mang gene bệnh Aa = 2/3.',
  },
  {
    id: 'hack-11',
    title: 'Hệ mạch: Mao chậm – Tĩnh thấp',
    subject: 'Sinh học',
    rule: 'Vận tốc máu chậm nhất ở MAO MẠCH (tổng tiết diện lớn nhất); huyết áp thấp nhất ở TĨNH MẠCH!',
  },
  {
    id: 'hack-12',
    title: 'Thống kê 12: ΔQ chống ngoại lệ',
    subject: 'Toán học',
    rule: 'Khoảng tứ phân vị ΔQ = Q₃ − Q₁ không bị nhiễu bởi giá trị ngoại lệ; độ lệch chuẩn s = √(s²).',
  },
];

export const FEYNMAN_TOPICS_BY_SUBJECT: Record<B00Subject, string[]> = {
  'Toán học': [
    'Đơn điệu, Cực trị & Tiệm cận hàm số',
    'GTLN – GTNN & Bài toán tối ưu thực tế',
    'Nguyên hàm – Tích phân & Diện tích – Thể tích',
    'Hệ tọa độ Oxyz: Góc & Khoảng cách',
    'Xác suất có điều kiện & Công thức Bayes',
    'Mẫu số liệu ghép nhóm (ΔQ, s²)',
  ],
  'Hóa học': [
    'Ester – Lipid & Bẫy Ester Phenol',
    'Carbohydrate & Phản ứng nhận biết',
    'Amino acid – Peptide & Phản ứng Biuret',
    'Pin điện hóa Zn–Cu & Cầu muối',
    'Điện phân dung dịch & Định luật Faraday',
    'Chuẩn độ Axit–Bazơ & Hệ đệm pH',
  ],
  'Sinh học': [
    'Nhân đôi DNA, Phiên mã & Dịch mã',
    'Điều hòa biểu hiện gene (Operon Lac)',
    'Đột biến gene & Đột biến NST',
    'Liên kết gene & Hoán vị gene (f/2)',
    'Di truyền quần thể (Hardy–Weinberg)',
    'Phả hệ người & Sinh lý Synapse / Nephron',
  ],
};
