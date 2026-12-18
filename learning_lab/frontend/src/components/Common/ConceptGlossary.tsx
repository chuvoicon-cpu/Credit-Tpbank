import { useState } from "react";
import { BookOpen, Search, X } from "lucide-react";
import { KaTeXFormula } from "../Math/KaTeXFormula";

export interface GlossaryEntry {
  term: string;
  viTitle: string;
  eli5: string;
  formula?: string;
  chapterId: string;
  chapterLabel: string;
}

export const GLOSSARY_ENTRIES: GlossaryEntry[] = [
  {
    term: "PD (Probability of Default)",
    viTitle: "Xác suất vỡ nợ",
    eli5: "Khả năng từ 0% đến 100% rằng người vay sẽ trễ hạn nặng hoặc không trả được nợ trong kỳ quan sát.",
    formula: String.raw`\mathrm{PD} = P(Y = 1 \mid X) = \frac{1}{1 + e^{-z}}`,
    chapterId: "ch01",
    chapterLabel: "Chương 01",
  },
  {
    term: "LGD & EAD",
    viTitle: "Tỷ lệ tổn thất & Dư nợ khi vỡ nợ",
    eli5: "Nếu cho vay $10,000 (EAD) và khi vỡ nợ ngân hàng thu hồi được 55%, phần mất trắng 45% chính là LGD ($4,500).",
    formula: String.raw`\mathrm{EL} = \mathrm{PD} \times \mathrm{LGD} \times \mathrm{EAD}`,
    chapterId: "ch01",
    chapterLabel: "Chương 01",
  },
  {
    term: "Break-even PD*",
    viTitle: "Ngưỡng vỡ nợ hòa vốn",
    eli5: "Mức rủi ro cao nhất mà khoản vay vẫn hòa vốn giữa lãi thu từ khách tốt và tổn thất từ khách xấu. Trên ngưỡng này ngân hàng lỗ kỳ vọng.",
    formula: String.raw`\mathrm{PD}^* = \frac{m}{m + \mathrm{LGD}} = \frac{0.12}{0.12 + 0.45} \approx 21.05\%`,
    chapterId: "ch01",
    chapterLabel: "Chương 01",
  },
  {
    term: "Sentinel Codes (-9, -8, -7)",
    viTitle: "Mã trạng thái đặc biệt (các số âm trong FICO HELOC)",
    eli5: "Không phải số đo âm! -9 = Không có hồ sơ tín dụng tại Bureau (Thin-file / hồ sơ trắng); -8 = Không có tài khoản hoặc truy vấn hợp lệ để tính chỉ số; -7 = Sự kiện chưa từng xảy ra / Không áp dụng (vd: số tháng từ lần trễ hạn gần nhất = -7 nghĩa là chưa từng trễ hạn). Phải tách riêng thành giỏ đặc biệt trước khi tính trung bình hay chia cây.",
    chapterId: "ch02",
    chapterLabel: "Chương 02",
  },
  {
    term: "Data Leakage",
    viTitle: "Rò rỉ dữ liệu",
    eli5: "Giống như cho học sinh xem trước đề thi thật: dùng thông tin của Validation/Test để chia giỏ, tính WoE hoặc chọn biến khiến kết quả đẹp giả tạo.",
    chapterId: "ch03",
    chapterLabel: "Chương 03",
  },
  {
    term: "Gini Impurity & Entropy",
    viTitle: "Độ hỗn loạn của một nhóm",
    eli5: "Bằng 0 khi nhóm hoàn toàn thuần nhất (100% Good hoặc 100% Bad), đạt đỉnh khi tỷ lệ 50/50. Cây quyết định chọn điểm cắt làm giảm độ hỗn loạn nhiều nhất.",
    formula: String.raw`G(p) = 2p(1-p), \quad H(p) = -p\log_2 p - (1-p)\log_2(1-p)`,
    chapterId: "ch05",
    chapterLabel: "Chương 05",
  },
  {
    term: "Monotonic Optimal Binning (CP-SAT)",
    viTitle: "Chia giỏ đơn điệu 2 giai đoạn",
    eli5: "Gộp các khoảng nhỏ bị giật lên xuống (zig-zag) thành ≤6 nhóm sao cho điểm tốt hơn luôn có tỷ lệ vỡ nợ thấp hơn (hoặc ngược lại) một chiều mượt mà.",
    chapterId: "ch05",
    chapterLabel: "Chương 05",
  },
  {
    term: "WoE (Weight of Evidence)",
    viTitle: "Trọng số bằng chứng của một nhóm",
    eli5: "So sánh tỷ trọng của nhóm này trong toàn bộ khách Bad so với toàn bộ khách Good. Bằng 0 khi ngang mặt bằng chung; khác 0 khi lệch về Good hoặc Bad.",
    formula: String.raw`\mathrm{WoE}_i = \ln\!\left(\frac{p_{\text{Bad},i}}{p_{\text{Good},i}}\right)`,
    chapterId: "ch06",
    chapterLabel: "Chương 06",
  },
  {
    term: "IV (Information Value)",
    viTitle: "Sức mạnh phân biệt của cả biến",
    eli5: "Tổng đóng góp của mọi nhóm trong một biến. IV dùng để xếp hạng và chọn biến (ngưỡng repo ≥ 0.02), còn WoE dùng để mã hóa giá trị đưa vào mô hình.",
    formula: String.raw`\mathrm{IV} = \sum_i (p_{\text{Bad},i} - p_{\text{Good},i}) \cdot \mathrm{WoE}_i`,
    chapterId: "ch06",
    chapterLabel: "Chương 06",
  },
  {
    term: "Suppressor Feature",
    viTitle: "Biến bị đảo dấu do đa cộng tuyến",
    eli5: "Khi hai biến liên quan chặt cùng vào hồi quy, một biến bị ép mang hệ số ngược chiều rủi ro (thưởng điểm cho hành vi xấu) nên Champion tỉa bỏ 3 biến này.",
    chapterId: "ch06",
    chapterLabel: "Chương 06",
  },
  {
    term: "Log-Odds & Sigmoid",
    viTitle: "Tỷ lệ cược logarit & Hàm chữ S",
    eli5: "Mô hình cộng điểm tuyến tính tạo ra log-odds chạy từ -∞ đến +∞; hàm Sigmoid nén con số đó mượt mà về xác suất PD nằm gọn trong (0, 1).",
    formula: String.raw`z = \beta_0 + \sum_j \beta_j \mathrm{WoE}_j, \quad \mathrm{PD} = \frac{1}{1+e^{-z}}`,
    chapterId: "ch07",
    chapterLabel: "Chương 07",
  },
  {
    term: "ROC-AUC, Gini & KS",
    viTitle: "Chỉ số đo khả năng xếp hạng rủi ro",
    eli5: "AUC là xác suất mô hình chấm khách Bad rủi ro hơn khách Good; Gini = 2·AUC − 1; KS là khoảng cách đứng lớn nhất tách giữa hai đường tích lũy Good và Bad.",
    formula: String.raw`\mathrm{Gini} = 2\mathrm{AUC} - 1, \quad \mathrm{KS} = \max_t |\mathrm{TPR}(t) - \mathrm{FPR}(t)|`,
    chapterId: "ch08",
    chapterLabel: "Chương 08",
  },
  {
    term: "PDO (Points to Double the Odds)",
    viTitle: "Điểm nhân đôi tỷ lệ an toàn",
    eli5: "Quy ước kéo giãn log-odds thành điểm nguyên dễ đọc: trong repo, 600 điểm ứng với Good:Bad = 1:1 và cứ tăng thêm 20 điểm thì tỷ lệ an toàn tăng gấp đôi.",
    formula: String.raw`\mathrm{Score} = \mathrm{Offset} - \mathrm{Factor}\cdot z, \quad \mathrm{Factor} = \frac{20}{\ln 2}`,
    chapterId: "ch09",
    chapterLabel: "Chương 09",
  },
  {
    term: "Prior Shift (King-Zeng / Bayes)",
    viTitle: "Dịch chuyển tỷ lệ vỡ nợ nền",
    eli5: "Tập huấn luyện FICO HELOC cân bằng 50% Bad, nhưng danh mục ngân hàng thật chỉ khoảng 5% Bad — công thức Bayes chỉnh intercept mà không làm đổi AUC.",
    formula: String.raw`z_{\text{prod}} = z_{\text{sample}} + \ln\frac{\pi_{\text{prod}}}{1-\pi_{\text{prod}}} - \ln\frac{\pi_{\text{sample}}}{1-\pi_{\text{sample}}}`,
    chapterId: "ch10",
    chapterLabel: "Chương 10",
  },
  {
    term: "SHAP Values",
    viTitle: "Đóng góp từng biến vào dự đoán",
    eli5: "Chia công bằng phần chênh lệch giữa dự đoán của khách hàng hiện tại và mặt bằng trung bình về cho từng biến. SHAP đo liên kết dự báo, không chứng minh nhân quả.",
    formula: String.raw`\mathrm{PD}(x) = \sigma\!\left(\phi_0 + \sum_j \phi_j(x)\right)`,
    chapterId: "ch11",
    chapterLabel: "Chương 11",
  },
  {
    term: "PSI (Population Stability Index)",
    viTitle: "Chỉ số ổn định phân phối",
    eli5: "Đo xem tệp khách hàng hôm nay có bị dịch chuyển khác xa lúc huấn luyện hay không (< 0.10 ổn định, 0.10–0.25 theo dõi, ≥ 0.25 trôi dạt mạnh).",
    formula: String.raw`\mathrm{PSI} = \sum_i (q_i - p_i)\ln\!\left(\frac{q_i}{p_i}\right)`,
    chapterId: "ch12",
    chapterLabel: "Chương 12",
  },
];

export function ConceptGlossaryModal({
  open,
  onClose,
  onSelectChapter,
}: {
  open: boolean;
  onClose: () => void;
  onSelectChapter: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  if (!open) return null;

  const filtered = GLOSSARY_ENTRIES.filter((e) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      e.term.toLowerCase().includes(q) ||
      e.viTitle.toLowerCase().includes(q) ||
      e.eli5.toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Từ điển thuật ngữ Credit Risk"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#0f4c81] dark:text-sky-400" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Từ điển Thuật ngữ &amp; Ký hiệu Toán học (Giải thích Đời thường)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng từ điển"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Lọc nhanh: WoE, IV, Gini, PDO, SHAP, PSI, Leakage..."
              className="flex-1 bg-transparent text-sm outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid gap-3 sm:grid-cols-2">
          {filtered.map((item) => (
            <div
              key={item.term}
              className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/50 p-4 flex flex-col justify-between gap-2.5"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-[#0f4c81] dark:text-sky-300">{item.term}</div>
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{item.viTitle}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectChapter(item.chapterId);
                      onClose();
                    }}
                    className="shrink-0 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-[#0f4c81] hover:text-[#0f4c81]"
                  >
                    {item.chapterLabel} →
                  </button>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{item.eli5}</p>
                {item.formula && (
                  <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950 px-2.5 py-1.5">
                    <KaTeXFormula latex={item.formula} />
                  </div>
                )}
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="col-span-full py-10 text-center text-xs text-slate-500">
              Không tìm thấy thuật ngữ phù hợp.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
