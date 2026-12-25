import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Play, RotateCcw, Trash2 } from 'lucide-react';
import type {
  BenchmarkRecord,
  HumanTestRecord,
  PerturbationConfig,
  TextConfig,
} from '../lib/types';
import { ADVSPOT_CATEGORY_LABELS } from '../lib/types';
import { BASE_PERTURBATION, PRESETS } from '../lib/presets';
import {
  applyPerturbations,
  computeFaithfulnessMetrics,
  computeImageMetrics,
  renderTextToCanvas,
  simulateRedTeamPipeline,
} from '../lib/perturbationEngine';

interface HumanTestViewProps {
  textConfig: TextConfig;
  currentConfig: PerturbationConfig;
  currentPresetId: string | null;
  humanRecords: HumanTestRecord[];
  machineRecords: BenchmarkRecord[];
  onAddHumanRecord: (rec: HumanTestRecord) => void;
  onDeleteHumanRecord: (id: string) => void;
  onClearHumanRecords: () => void;
}

/** Randomized blind strings covering CJK + Latin + punctuation/special symbols */
const BLIND_SENTENCES = [
  '单价：¥39.80；数量=12（含税6%）',
  '账号：Chen_Yu@lab-09.cn | 口令: K#7!p',
  '坐标[14,28] → 误差±0.5%; 状态:OK',
  '请核对编号: WS-6042; 不要把;写成；',
  '比例={3:4}, 公式: x+0.1*sin(x)≠0',
  '备注：“总计$1,240.00，折扣-15%”',
];

export function HumanTestView({
  textConfig,
  currentConfig,
  currentPresetId,
  humanRecords,
  machineRecords,
  onAddHumanRecord,
  onDeleteHumanRecord,
  onClearHumanRecords,
}: HumanTestViewProps) {
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    currentPresetId ?? 'connection_breaker_cjk'
  );
  const [phase, setPhase] = useState<'idle' | 'reading' | 'result'>('idle');
  const [blindText, setBlindText] = useState('');
  const [typedText, setTypedText] = useState('');
  const [startMs, setStartMs] = useState<number>(0);
  const [lastRecord, setLastRecord] = useState<HumanTestRecord | null>(null);
  const [strictMode, setStrictMode] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement>(null);

  const activePreset = PRESETS.find((p) => p.id === selectedPresetId);

  const startBlindTrial = async () => {
    const pick = BLIND_SENTENCES[Math.floor(Math.random() * BLIND_SENTENCES.length)];
    const seed = Math.floor(Math.random() * 99999) + 1;
    const cfgToUse: PerturbationConfig =
      selectedPresetId === 'current_custom'
        ? { ...currentConfig, seed }
        : { ...BASE_PERTURBATION, ...(activePreset?.patch ?? {}), seed };

    setBlindText(pick);
    setTypedText('');
    setLastRecord(null);
    setPhase('reading');

    // Render after frame so canvas mounts
    requestAnimationFrame(async () => {
      const target = canvasRef.current;
      if (!target) return;
      const srcCanvas = document.createElement('canvas');
      renderTextToCanvas(
        srcCanvas,
        {
          ...textConfig,
          content: pick,
          fontSize: 34,
          width: 780,
          height: 200,
          bgStyle: 'white',
        },
        seed
      );
      const rawPert = document.createElement('canvas');
      applyPerturbations(srcCanvas, rawPert, cfgToUse);
      const finalCanvas = await simulateRedTeamPipeline(rawPert, cfgToUse);

      target.width = finalCanvas.width;
      target.height = finalCanvas.height;
      const ctx = target.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, target.width, target.height);
        ctx.drawImage(finalCanvas, 0, 0);
      }

      const imgMetrics = computeImageMetrics(srcCanvas, finalCanvas);
      // Store metrics snapshot on dataset attribute to avoid extra state jitter
      target.dataset.psnr = imgMetrics.psnrDb === null ? '' : String(imgMetrics.psnrDb);
      target.dataset.ssim = String(imgMetrics.ssim);
      setStartMs(performance.now());
    });
  };

  useEffect(() => {
    // Allow resetting cleanly when preset changes while in result
    if (phase === 'result') {
      setLastRecord(null);
    }
  }, [selectedPresetId]);

  const submitBlindTrial = (e: React.FormEvent) => {
    e.preventDefault();
    if (phase !== 'reading') return;
    const elapsedMs = Math.max(200, Math.round(performance.now() - startMs));
    const fm = computeFaithfulnessMetrics(blindText, typedText, undefined, strictMode);
    const charCount = Math.max(1, Array.from(blindText.replace(/\s+/g, '')).length);
    const target = canvasRef.current;
    const psnrRaw = target?.dataset.psnr;
    const ssimRaw = target?.dataset.ssim;

    const record: HumanTestRecord = {
      id: `hum_${Date.now()}`,
      createdAt: new Date().toISOString(),
      presetId: selectedPresetId,
      presetName:
        selectedPresetId === 'current_custom'
          ? '当前工作台自定义'
          : activePreset?.name ?? selectedPresetId,
      advSpotCategory:
        selectedPresetId === 'current_custom'
          ? 'spatial_manipulation'
          : activePreset?.advSpotCategory ?? 'spatial_manipulation',
      groundTruth: blindText,
      typedText,
      humanCer: fm.cer,
      humanAccuracy: Math.max(0, Math.round((100 - fm.cer) * 10) / 10),
      symbolCer: fm.symbolCer,
      elapsedMs,
      msPerChar: Math.round(elapsedMs / charCount),
      psnrDb: psnrRaw ? Number(psnrRaw) : null,
      ssim: ssimRaw ? Number(ssimRaw) : 1,
    };

    onAddHumanRecord(record);
    setLastRecord(record);
    setPhase('result');
  };

  // Aggregate Pareto chart points by presetId (pairing average Human Accuracy vs average Machine CER)
  const paretoPoints = useMemo(() => {
    const presetIds = new Set<string>();
    humanRecords.forEach((r) => presetIds.add(r.presetId));
    machineRecords.forEach((r) => {
      if (r.presetId) presetIds.add(r.presetId);
    });

    const pts: Array<{
      id: string;
      label: string;
      humanAcc: number;
      machineCer: number;
      msPerChar: number;
      nHuman: number;
      nMachine: number;
    }> = [];

    presetIds.forEach((pid) => {
      const hrs = humanRecords.filter((r) => r.presetId === pid);
      const mrs = machineRecords.filter((r) => r.presetId === pid && r.cer !== null);
      if (hrs.length === 0 || mrs.length === 0) return;

      const avgHumanAcc = hrs.reduce((s, r) => s + r.humanAccuracy, 0) / hrs.length;
      const avgMs = hrs.reduce((s, r) => s + r.msPerChar, 0) / hrs.length;
      const avgMachineCer = mrs.reduce((s, r) => s + (r.cer ?? 0), 0) / mrs.length;
      const label = hrs[0]?.presetName ?? mrs[0]?.presetName ?? pid;

      pts.push({
        id: pid,
        label,
        humanAcc: Math.min(100, Math.max(0, avgHumanAcc)),
        machineCer: Math.min(100, Math.max(0, avgMachineCer)),
        msPerChar: Math.round(avgMs),
        nHuman: hrs.length,
        nMachine: mrs.length,
      });
    });

    return pts;
  }, [humanRecords, machineRecords]);

  return (
    <div className="max-w-[1160px] mx-auto space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold text-slate-900">人类可读性盲测（替代单纯看 SSIM）</h1>
        <p className="text-xs sm:text-[13px] text-slate-500">
          随机抽取未看过的「中英文 + 标点特殊符号」短句进行渲染与定时盲读，量化真实人类准确率、标点错误率与阅读耗时（ms/字），并与大模型实测组成 Pareto 前沿。
        </p>
      </div>

      {/* Blind Trial Box */}
      <section className="bg-white border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <label className="text-xs font-medium text-slate-700">被测扰动方案</label>
            <select
              value={selectedPresetId}
              onChange={(e) => setSelectedPresetId(e.target.value)}
              disabled={phase === 'reading'}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-600"
            >
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="current_custom">当前工作台自定义参数</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={strictMode}
                onChange={(e) => setStrictMode(e.target.checked)}
                className="accent-blue-700"
              />
              <span>严格区分大小写与全半角标点</span>
            </label>
          </div>

          <button
            type="button"
            onClick={startBlindTrial}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded transition-colors whitespace-nowrap"
          >
            {phase === 'idle' ? <Play className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
            <span>{phase === 'idle' ? '开始随机盲测' : '换一条再测'}</span>
          </button>
        </div>

        {phase === 'idle' && (
          <div className="py-10 px-6 bg-slate-50 border border-dashed border-slate-300 text-center space-y-1.5">
            <p className="text-sm font-medium text-slate-800">点击右上角「开始随机盲测」</p>
            <p className="text-xs text-slate-500">
              测试期间原文将被隐藏，系统自动从图像渲染完成时开始计时，按实际输入计算字符与标点准确度。
            </p>
          </div>
        )}

        {(phase === 'reading' || phase === 'result') && (
          <div className="space-y-4">
            <div className="p-4 canvas-checkerboard border border-slate-200 flex items-center justify-center overflow-auto">
              <canvas ref={canvasRef} className="block max-w-full h-auto border border-slate-300 bg-white" />
            </div>

            {phase === 'reading' && (
              <form onSubmit={submitBlindTrial} className="space-y-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    请输入你从图中看到的完整文字（包括标点符号，不需保留换行）：
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={typedText}
                    onChange={(e) => setTypedText(e.target.value)}
                    placeholder="按你肉眼读到的内容直接输入，回车提交…"
                    className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded transition-colors"
                  >
                    提交并停止计时
                  </button>
                </div>
              </form>
            )}

            {phase === 'result' && lastRecord && (
              <div className="p-4 bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>本次盲测已记录</span>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-800">
                    <span>人类准确率：{lastRecord.humanAccuracy.toFixed(1)}%</span>
                    <span>
                      标点 CER：{lastRecord.symbolCer === null ? '—' : `${lastRecord.symbolCer.toFixed(1)}%`}
                    </span>
                    <span>耗时：{(lastRecord.elapsedMs / 1000).toFixed(2)}s ({lastRecord.msPerChar} ms/字)</span>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
                  <div className="p-2.5 bg-white border border-slate-200">
                    <div className="text-[11px] font-sans text-slate-400 mb-1">真实原文</div>
                    <div className="text-slate-900 break-all">{lastRecord.groundTruth}</div>
                  </div>
                  <div className="p-2.5 bg-white border border-slate-200">
                    <div className="text-[11px] font-sans text-slate-400 mb-1">你的输入</div>
                    <div className="text-slate-900 break-all">{lastRecord.typedText || '(空)'}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Pareto Frontier SVG Scatter Chart */}
      <section className="bg-white border border-slate-200 p-5 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              人类准确率 vs 机器错误率 Pareto 散点图
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              越靠近<strong className="font-semibold text-slate-800">右上角</strong>代表越理想（人眼高准确、模型高 CER）。同一预设须同时拥有「人类盲测」与「模型实测」记录后才会绘制点位。
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            已配对预设：{paretoPoints.length} 个
          </span>
        </div>

        <div className="w-full overflow-x-auto">
          <svg viewBox="0 0 640 260" className="w-full max-w-[760px] h-auto" role="img" aria-label="人类准确率与机器错误率 Pareto 散点图">
            <rect x="64" y="20" width="540" height="200" fill="#F8FAFC" stroke="#CBD5E1" />
            {/* Ideal zone highlight (Human Acc >= 80%, Machine CER >= 60%) */}
            <rect x="496" y="20" width="108" height="80" fill="#ECFDF5" opacity="0.85" />
            <text x="598" y="34" textAnchor="end" className="fill-emerald-700 text-[10px] font-sans font-medium">
              理想目标区
            </text>

            {/* Gridlines */}
            {[20, 40, 60, 80].map((v) => {
              const x = 64 + (v / 100) * 540;
              const y = 220 - (v / 100) * 200;
              return (
                <g key={v}>
                  <line x1={x} y1="20" x2={x} y2="220" stroke="#E2E8F0" strokeDasharray="3 3" />
                  <line x1="64" y1={y} x2="604" y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                  <text x={x} y="236" textAnchor="middle" className="fill-slate-400 text-[10px] font-mono">{v}%</text>
                  <text x="56" y={y + 3} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">{v}%</text>
                </g>
              );
            })}
            <text x="64" y="236" textAnchor="middle" className="fill-slate-400 text-[10px] font-mono">0%</text>
            <text x="604" y="236" textAnchor="middle" className="fill-slate-400 text-[10px] font-mono">100%</text>
            <text x="56" y="223" textAnchor="end" className="fill-slate-400 text-[10px] font-mono">0%</text>
            <text x="56" y="24" textAnchor="end" className="fill-slate-400 text-[10px] font-mono">100%</text>

            {/* Axis Titles */}
            <text x="334" y="253" textAnchor="middle" className="fill-slate-600 text-[11px] font-sans font-medium">
              人类盲测准确率（越高越好读） →
            </text>
            <text
              x="16"
              y="120"
              textAnchor="middle"
              transform="rotate(-90, 16, 120)"
              className="fill-slate-600 text-[11px] font-sans font-medium"
            >
              机器 CER 错误率（越高越难读） →
            </text>

            {paretoPoints.length === 0 ? (
              <text x="334" y="124" textAnchor="middle" className="fill-slate-400 text-xs font-sans">
                完成至少 1 次同预设的「人类盲测」与「工作台视觉模型实测」后自动绘点
              </text>
            ) : (
              paretoPoints.map((pt) => {
                const cx = 64 + (pt.humanAcc / 100) * 540;
                const cy = 220 - (pt.machineCer / 100) * 200;
                return (
                  <g key={pt.id}>
                    <circle cx={cx} cy={cy} r="6" fill="#1D4ED8" stroke="#FFFFFF" strokeWidth="2" />
                    <text
                      x={Math.min(590, cx + 10)}
                      y={cy + 4}
                      textAnchor={cx > 480 ? 'end' : 'start'}
                      dx={cx > 480 ? -18 : 0}
                      className="fill-slate-800 text-[10px] font-sans font-medium"
                    >
                      {pt.label} ({pt.humanAcc.toFixed(0)}%, {pt.machineCer.toFixed(0)}%)
                    </text>
                  </g>
                );
              })
            )}
          </svg>
        </div>
      </section>

      {/* Human Test Records Table */}
      <section className="bg-white border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">历史盲测记录 ({humanRecords.length})</h2>
          {humanRecords.length > 0 && (
            <button
              type="button"
              onClick={onClearHumanRecords}
              className="text-xs text-slate-500 hover:text-rose-700"
            >
              清空记录
            </button>
          )}
        </div>
        {humanRecords.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">暂无人类盲测数据</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-semibold">扰动方案</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">AdvSpot 类别</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">人类准确率</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">标点 CER</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">耗时 (ms/字)</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">PSNR</th>
                  <th className="py-2.5 px-3 font-semibold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {humanRecords.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{r.presetName}</td>
                    <td className="py-2.5 px-3 text-[11px] font-mono text-slate-500 whitespace-nowrap">
                      {ADVSPOT_CATEGORY_LABELS[r.advSpotCategory]}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {r.humanAccuracy.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {r.symbolCer === null ? '—' : `${r.symbolCer.toFixed(1)}%`}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {r.msPerChar}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {r.psnrDb === null ? '∞' : `${r.psnrDb.toFixed(1)} dB`}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteHumanRecord(r.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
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
      </section>
    </div>
  );
}
