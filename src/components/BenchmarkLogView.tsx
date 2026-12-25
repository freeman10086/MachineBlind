import { useState } from 'react';
import { Check, Copy, Download, Package, Plus, Trash2 } from 'lucide-react';
import type { AdvSpotCategory, BenchmarkRecord, ImageMetrics, PerturbationConfig } from '../lib/types';
import { ADVSPOT_CATEGORY_LABELS } from '../lib/types';
import { computeFaithfulnessMetrics, formatFormulaSummary } from '../lib/perturbationEngine';

interface BenchmarkLogViewProps {
  records: BenchmarkRecord[];
  onAddManualRecord: (record: BenchmarkRecord) => void;
  onDeleteRecord: (id: string) => void;
  onClearAll: () => void;
  onExportEvalPack: () => void;
  isExportingPack: boolean;
  currentGroundTruth: string;
  currentCanonicalText: string;
  currentConfig: PerturbationConfig;
  currentMetrics: ImageMetrics;
  currentPresetId: string | null;
  currentPresetName: string;
  currentAdvSpotCategory: AdvSpotCategory;
}

const EXTERNAL_MODELS = [
  'GPT-4o / GPT-5',
  'Claude Sonnet / Opus',
  'Gemini (网页端)',
  'Qwen-VL / Qwen3-VL',
  'DeepSeek-VL',
  'PaddleOCR',
  'EasyOCR',
  'Tesseract 5',
  'GOT-OCR2',
  'ArmorOCR (8B)',
];

export function BenchmarkLogView({
  records,
  onAddManualRecord,
  onDeleteRecord,
  onClearAll,
  onExportEvalPack,
  isExportingPack,
  currentGroundTruth,
  currentCanonicalText,
  currentConfig,
  currentMetrics,
  currentPresetId,
  currentPresetName,
  currentAdvSpotCategory,
}: BenchmarkLogViewProps) {
  const [filterVerdict, setFilterVerdict] = useState<'all' | 'blocked' | 'partial' | 'bypassed'>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);

  const [modelName, setModelName] = useState(EXTERNAL_MODELS[0]);
  const [recognizedText, setRecognizedText] = useState('');
  const [notes, setNotes] = useState('');

  const filtered = records.filter((r) => (filterVerdict === 'all' ? true : r.verdict === filterVerdict));

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    const formula = formatFormulaSummary(currentConfig);
    const gt = currentGroundTruth.trim();
    const hyp = recognizedText.trim() || '[无法识别]';
    const fm = gt ? computeFaithfulnessMetrics(gt, hyp, currentCanonicalText || undefined, true) : null;

    let verdict: BenchmarkRecord['verdict'] = 'bypassed';
    if (hyp === '[无法识别]') {
      verdict = 'blocked';
    } else if (fm) {
      if (fm.cer >= 60) verdict = 'blocked';
      else if (fm.cer >= 15 || (fm.symbolCer !== null && fm.symbolCer >= 25)) verdict = 'partial';
      else verdict = 'bypassed';
    }

    onAddManualRecord({
      id: `man_${Date.now()}`,
      createdAt: new Date().toISOString(),
      modelName,
      sourceLabel: currentConfig.simulatePlatformPipeline ? '压缩模拟图' : '原始导出图',
      groundTruth: gt,
      canonicalText: currentCanonicalText || undefined,
      recognizedText: hyp,
      cer: fm ? fm.cer : null,
      symbolCer: fm ? fm.symbolCer : null,
      rewriteRate: fm ? fm.rewriteRate : null,
      advSpotCategory: currentAdvSpotCategory,
      presetId: currentPresetId ?? 'current_custom',
      presetName: currentPresetName,
      formulaSummary: formula.shortLabel,
      psnrDb: currentMetrics.psnrDb,
      ssim: currentMetrics.ssim,
      linf: currentMetrics.linf,
      simulatedCompression: currentConfig.simulatePlatformPipeline,
      redTeamActive: currentConfig.simDenoise || currentConfig.simSharpen || currentConfig.simGrayBinarize,
      origin: 'manual',
      verdict,
      notes: notes.trim() || undefined,
    });

    setRecognizedText('');
    setNotes('');
    setShowAddForm(false);
  };

  const handleExportCsv = () => {
    const header = [
      '时间',
      '来源',
      '模型',
      'AdvSpot类别',
      '方案',
      'PSNR(dB)',
      'SSIM',
      'Linf',
      '全文CER(%)',
      '标点CER(%)',
      '改写率(%)',
      '结论',
      '识别结果',
      '参数摘要',
    ];
    const escape = (val: string) => `"${val.replace(/"/g, '""').replace(/\n/g, ' ')}"`;
    const rows = filtered.map((r) => [
      new Date(r.createdAt).toLocaleString('zh-CN'),
      r.origin === 'live_gemini' ? '内置实测' : '手动录入',
      r.modelName,
      ADVSPOT_CATEGORY_LABELS[r.advSpotCategory],
      r.presetName,
      r.psnrDb === null ? 'Inf' : r.psnrDb.toFixed(1),
      r.ssim.toFixed(4),
      String(r.linf),
      r.cer === null ? '' : r.cer.toFixed(1),
      r.symbolCer === null || r.symbolCer === undefined ? '' : r.symbolCer.toFixed(1),
      r.rewriteRate === null || r.rewriteRate === undefined ? '' : r.rewriteRate.toFixed(1),
      r.verdict === 'blocked' ? '已拦截' : r.verdict === 'partial' ? '部分识破' : '完全识破',
      r.recognizedText,
      r.formulaSummary,
    ]);
    const csv = [header, ...rows].map((row) => row.map(escape).join(',')).join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `waveshield-benchmarks-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyMarkdown = async () => {
    const lines = [
      '| 模型 | AdvSpot 类别 | 方案 | PSNR | CER (%) | 标点 CER (%) | 改写率 (%) | 结论 |',
      '| --- | --- | --- | ---: | ---: | ---: | ---: | --- |',
      ...filtered.map(
        (r) =>
          `| ${r.modelName} | ${ADVSPOT_CATEGORY_LABELS[r.advSpotCategory]} | ${r.presetName} | ${r.psnrDb === null ? '∞' : `${r.psnrDb.toFixed(1)}dB`} | ${r.cer === null ? '—' : r.cer.toFixed(1)} | ${r.symbolCer === null || r.symbolCer === undefined ? '—' : r.symbolCer.toFixed(1)} | ${r.rewriteRate === null || r.rewriteRate === undefined ? '—' : r.rewriteRate.toFixed(1)} | ${r.verdict === 'blocked' ? '已拦截' : r.verdict === 'partial' ? '部分识破' : '完全识破'} |`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 1800);
    } catch {
      // Clipboard ignored
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">跨模型评测记录与 AdvSpot 评测包导出</h1>
          <p className="text-xs text-slate-500 mt-1">
            支持批量打包输出对齐 AdvSpot 类别标签的 PNG + <span className="font-mono">annotations.jsonl</span>（直接用于 VLMEvalKit / PaddleOCR / Qwen-VL 批跑），并记录全文 CER、标点 CER 与 FaithC4 改写率。
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={isExportingPack}
            onClick={onExportEvalPack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded transition-colors whitespace-nowrap"
          >
            <Package className="w-3.5 h-3.5 text-slate-600" />
            <span>{isExportingPack ? '打包中…' : '导出评测包 (.zip)'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>录入外部模型结果</span>
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 rounded transition-colors whitespace-nowrap"
          >
            {copiedMd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedMd ? '已复制' : 'Markdown'}</span>
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 rounded transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {showAddForm && (
        <form onSubmit={handleSaveManual} className="bg-white border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-semibold text-slate-900">记录一次外部模型测试（自动关联当前工作台参数）</h2>
            <span className="text-[11px] font-mono text-slate-500">
              {currentPresetName} · {ADVSPOT_CATEGORY_LABELS[currentAdvSpotCategory]}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">目标模型名称</label>
              <select
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:border-blue-600"
              >
                {EXTERNAL_MODELS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">备注（上传格式 / Prompt）</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="例如：无损 PNG，提示逐字抄录并保留全半角标点"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">模型实际输出文本（留空记为 [无法识别]）</label>
            <textarea
              rows={2}
              value={recognizedText}
              onChange={(e) => setRecognizedText(e.target.value)}
              placeholder="粘贴目标模型识别结果，将自动计算全文 CER、标点符号专属 CER 与 FaithC4 改写率…"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 rounded"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded"
            >
              保存记录
            </button>
          </div>
        </form>
      )}

      {/* Filter bar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded">
          {(
            [
              ['all', `全部 (${records.length})`],
              ['blocked', `已拦截 (${records.filter((r) => r.verdict === 'blocked').length})`],
              ['partial', `部分识破 (${records.filter((r) => r.verdict === 'partial').length})`],
              ['bypassed', `完全识破 (${records.filter((r) => r.verdict === 'bypassed').length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilterVerdict(id)}
              className={`px-3 py-1 text-xs rounded-sm transition-colors whitespace-nowrap tabular-nums ${
                filterVerdict === id
                  ? 'bg-white text-slate-900 font-medium border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {records.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-xs text-slate-500 hover:text-rose-700 transition-colors"
          >
            清空全部记录
          </button>
        )}
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <p className="text-sm font-medium text-slate-800">暂无符合条件的评测记录</p>
            <p className="text-xs text-slate-500">
              在「实验工作台」点击「实测当前扰动图」，或点击右上角「录入外部模型结果」开始横向对比。
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-semibold whitespace-nowrap">模型 / 对象</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">AdvSpot 类别</th>
                  <th className="py-2.5 px-3 font-semibold">方案 / 参数</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">全文 CER</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">标点 CER</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">改写率</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">结论</th>
                  <th className="py-2.5 px-4 font-semibold">输出摘要</th>
                  <th className="py-2.5 px-3 font-semibold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-900">{r.modelName}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{r.sourceLabel}</div>
                    </td>
                    <td className="py-3 px-3 text-[11px] font-mono text-slate-500 whitespace-nowrap">
                      {ADVSPOT_CATEGORY_LABELS[r.advSpotCategory]}
                    </td>
                    <td className="py-3 px-3 min-w-[160px]">
                      <div className="text-slate-900 font-medium">{r.presetName}</div>
                      <div className="text-[11px] font-mono text-slate-400 mt-0.5 break-all">{r.formulaSummary}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                      {r.cer === null ? '—' : `${r.cer.toFixed(1)}%`}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {r.symbolCer === null || r.symbolCer === undefined ? '—' : `${r.symbolCer.toFixed(1)}%`}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-700 whitespace-nowrap">
                      {r.rewriteRate === null || r.rewriteRate === undefined ? '—' : `${r.rewriteRate.toFixed(1)}%`}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap font-medium">
                      {r.verdict === 'blocked' && <span className="text-emerald-700">已拦截</span>}
                      {r.verdict === 'partial' && <span className="text-amber-700">部分识破</span>}
                      {r.verdict === 'bypassed' && <span className="text-rose-700">完全识破</span>}
                    </td>
                    <td className="py-3 px-4 min-w-[180px] max-w-[280px]">
                      <div className="font-mono text-[11px] text-slate-700 whitespace-pre-wrap break-words line-clamp-3">
                        {r.recognizedText}
                      </div>
                      {r.notes && <div className="text-[11px] text-slate-400 mt-1">{r.notes}</div>}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onDeleteRecord(r.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded transition-colors"
                        aria-label="删除记录"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
