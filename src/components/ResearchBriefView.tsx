import { ExternalLink } from 'lucide-react';
import { RESEARCH_VERIFIED_PROJECTS } from '../lib/presets';

interface ResearchBriefViewProps {
  onTryPreset: (presetId: string) => void;
}

export function ResearchBriefView({ onTryPreset }: ResearchBriefViewProps) {
  return (
    <div className="max-w-[1160px] mx-auto space-y-7 pb-6">
      <section className="space-y-2 max-w-3xl">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
          已核实研究脉络与面向中英文标点场景的设计取舍
        </h1>
        <p className="text-sm leading-relaxed text-slate-600">
          目前公开文献中尚无经过独立大规模盲测验证、对人类几乎无损且能通杀所有 2025–2026 闭源 VLM 的通用「银弹」。
          本版 WaveShield Lab 筛选保留了以下 4 个最有实证价值的机制：
          <strong className="font-semibold text-slate-900">AURA 完形微断笔</strong>、
          <strong className="font-semibold text-slate-900">AIRRI 排版/条纹思路</strong>、
          <strong className="font-semibold text-slate-900">FaithC4 忠实度与改写率对照</strong>、以及
          <strong className="font-semibold text-slate-900">AdvSpot 5 大类标签与压缩/红队预处理测试</strong>。
        </p>
      </section>

      {/* Core Design Choices for CJK + English + Punctuation */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 p-5 space-y-2">
          <div className="text-xs font-mono text-slate-400">01. 拓扑微断笔</div>
          <h2 className="text-sm font-semibold text-slate-900">针对汉字与细标点的平衡</h2>
          <p className="text-xs leading-relaxed text-slate-600">
            不像波斯/阿语连写体那样容易被单次断笔摧毁，中英混合文档里的 <span className="font-mono">, . : ; ! ?</span> 面积极小。
            本版通过局部 8 邻域密度与跳变检测，优先在笔画交叉/细桥打 1–2px 微缺口，尽量保留标点主体轮廓。
          </p>
          <button
            type="button"
            onClick={() => onTryPreset('connection_breaker_cjk')}
            className="text-xs font-medium text-blue-700 hover:text-blue-900 underline underline-offset-4 pt-1"
          >
            加载「完形拓扑微断笔」预设
          </button>
        </div>

        <div className="bg-white border border-slate-200 p-5 space-y-2">
          <div className="text-xs font-mono text-slate-400">02. 标点 CER 与改写率</div>
          <h2 className="text-sm font-semibold text-slate-900">区分「真读错」与「脑补改回」</h2>
          <p className="text-xs leading-relaxed text-slate-600">
            通用 VLM 在短词或微扰下会把形近字与错误标点（如 <span className="font-mono">；↔;</span>、<span className="font-mono">未↔末</span>、<span className="font-mono">O↔0</span>）暗中改写回合理词句。
            实测面板现已拆解 <strong>全文 CER</strong>、<strong>标点/符号 CER</strong> 与 <strong>FaithC4 改写率</strong>。
          </p>
          <button
            type="button"
            onClick={() => onTryPreset('cjk_robust_combo')}
            className="text-xs font-medium text-blue-700 hover:text-blue-900 underline underline-offset-4 pt-1"
          >
            加载「中英混合抗压缩组合」
          </button>
        </div>

        <div className="bg-white border border-slate-200 p-5 space-y-2">
          <div className="text-xs font-mono text-slate-400">03. 红队清洗与 Pareto 前沿</div>
          <h2 className="text-sm font-semibold text-slate-900">不再只靠 SSIM 猜可读性</h2>
          <p className="text-xs leading-relaxed text-slate-600">
            左侧现支持一键模拟 JPEG 缩放、3×3 平滑去噪、锐化与 Otsu 灰度二值化；
            配合「人类盲测」页记录真实准确率与 ms/字耗时，直接绘制 <strong>Human Acc vs Machine CER</strong> 散点前沿。
          </p>
          <button
            type="button"
            onClick={() => onTryPreset('airri_hybrid')}
            className="text-xs font-medium text-blue-700 hover:text-blue-900 underline underline-offset-4 pt-1"
          >
            加载「排版抖动 + 条纹」预设
          </button>
        </div>
      </section>

      {/* Verified Repos Table */}
      <section className="bg-white border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">已核实的相关开源项目与数据集清单</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            严格区分作者自报结果与已录用/标准数据集基线，不把传统 OCR 崩盘等同于现代 VLM 失效。
          </p>
        </div>
        <div className="divide-y divide-slate-200">
          {RESEARCH_VERIFIED_PROJECTS.map((proj) => (
            <div key={proj.name} className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4 hover:bg-slate-50/60">
              <div className="space-y-1.5 max-w-3xl">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{proj.name}</h3>
                  <span className="text-[11px] font-mono text-slate-500">· {proj.venue}</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600">{proj.summary}</p>
              </div>
              <div className="flex flex-col items-start md:items-end gap-2 shrink-0 text-xs">
                <span className="text-[11px] font-medium text-slate-700">{proj.status}</span>
                <div className="flex items-center gap-3">
                  <a
                    href={proj.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-900 underline underline-offset-2 whitespace-nowrap"
                  >
                    <span>代码/论文</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  {proj.datasetUrl !== proj.url && (
                    <a
                      href={proj.datasetUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 underline underline-offset-2 whitespace-nowrap"
                    >
                      <span>数据/基准</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
