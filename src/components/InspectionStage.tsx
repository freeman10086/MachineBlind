import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  Grid,
  Loader2,
  Package,
  Play,
  ShieldAlert,
  ZoomIn,
} from 'lucide-react';
import type { ImageMetrics, PerturbationConfig, SourceMode, ViewMode } from '../lib/types';
import { formatFormulaSummary } from '../lib/perturbationEngine';

export interface LiveTestResult {
  target: 'perturbed' | 'clean';
  mode: 'ocr' | 'describe';
  text: string;
  cer: number | null;
  symbolCer: number | null;
  rewriteRate: number | null;
  rewriteCount: number;
  alteredPositions: number;
  elapsedMs: number;
  model: string;
  verdict: 'blocked' | 'partial' | 'bypassed';
}

interface InspectionStageProps {
  sourceMode: SourceMode;
  viewMode: ViewMode;
  onViewModeChange: (m: ViewMode) => void;
  config: PerturbationConfig;
  metrics: ImageMetrics;
  sourceCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  perturbedCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  diffCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  renderVersion: number;
  onDownloadJpeg: () => void;
  onExportEvalPack: () => void;
  isExportingPack: boolean;
  strictPunctMode: boolean;
  onStrictPunctModeChange: (strict: boolean) => void;
  isTesting: boolean;
  testError: string | null;
  lastTestResult: LiveTestResult | null;
  onRunLiveTest: (target: 'perturbed' | 'clean', mode: 'ocr' | 'describe') => void;
}

export function InspectionStage({
  sourceMode,
  viewMode,
  onViewModeChange,
  config,
  metrics,
  sourceCanvasRef,
  perturbedCanvasRef,
  diffCanvasRef,
  renderVersion,
  onDownloadJpeg,
  onExportEvalPack,
  isExportingPack,
  strictPunctMode,
  onStrictPunctModeChange,
  isTesting,
  testError,
  lastTestResult,
  onRunLiveTest,
}: InspectionStageProps) {
  const [splitPct, setSplitPct] = useState(50);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [showVitGrid, setShowVitGrid] = useState(false);
  const [zoom2x, setZoom2x] = useState(false);
  const [testMode, setTestMode] = useState<'ocr' | 'describe'>(sourceMode === 'image' ? 'describe' : 'ocr');

  const splitContainerRef = useRef<HTMLDivElement>(null);
  const displayOrigRef = useRef<HTMLCanvasElement>(null);
  const displayPertRef = useRef<HTMLCanvasElement>(null);
  const displayDiffRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    setTestMode(sourceMode === 'image' ? 'describe' : 'ocr');
  }, [sourceMode]);

  useEffect(() => {
    const copy = (from: HTMLCanvasElement | null, to: HTMLCanvasElement | null) => {
      if (!from || !to || from.width === 0 || from.height === 0) return;
      if (to.width !== from.width) to.width = from.width;
      if (to.height !== from.height) to.height = from.height;
      const ctx = to.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, to.width, to.height);
        ctx.drawImage(from, 0, 0);
      }
    };

    copy(sourceCanvasRef.current, displayOrigRef.current);
    copy(perturbedCanvasRef.current, displayPertRef.current);
    copy(diffCanvasRef.current, displayDiffRef.current);
  }, [renderVersion, viewMode, sourceCanvasRef, perturbedCanvasRef, diffCanvasRef]);

  const updateSplitFromClientX = (clientX: number) => {
    const el = splitContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    setSplitPct(Math.max(2, Math.min(98, pct)));
  };

  useEffect(() => {
    if (!isDraggingSplit) return;
    const onMove = (e: PointerEvent) => updateSplitFromClientX(e.clientX);
    const onUp = () => setIsDraggingSplit(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDraggingSplit]);

  const formula = formatFormulaSummary(config);
  const redTeamFlags: string[] = [];
  if (config.simulatePlatformPipeline) redTeamFlags.push(`缩放${config.simDownscale}%+Q${config.simJpegQuality}`);
  if (config.simDenoise) redTeamFlags.push('去噪');
  if (config.simSharpen) redTeamFlags.push('锐化');
  if (config.simGrayBinarize) redTeamFlags.push('Otsu二值化');

  const viewOptions: { id: ViewMode; label: string }[] = [
    { id: 'split', label: '分屏对比' },
    { id: 'side_by_side', label: '并排对照' },
    { id: 'perturbed', label: '扰动成图' },
    { id: 'diff', label: '像素差异图' },
  ];

  const vitGridOverlay = showVitGrid ? (
    <div
      className="pointer-events-none absolute inset-0"
      style={{
        backgroundImage:
          'linear-gradient(to right, rgba(29, 78, 216, 0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(29, 78, 216, 0.28) 1px, transparent 1px)',
        backgroundSize: `${Math.max(10, config.gratingPeriod || 14)}px ${Math.max(10, config.gratingPeriod || 14)}px`,
      }}
    />
  ) : null;

  const psnrText = metrics.psnrDb === null ? '∞' : `${metrics.psnrDb.toFixed(1)}`;
  const qualityHint =
    metrics.psnrDb === null
      ? '与原图一致'
      : metrics.psnrDb >= 30
        ? '轻度改写（易被压缩/脑补）'
        : metrics.psnrDb >= 18
          ? '核心评测区（须搭配人类盲测）'
          : '强干扰（留意标点是否受损）';

  return (
    <div className="flex-1 min-w-0 flex flex-col gap-4">
      <div className="bg-white border border-slate-200 flex flex-col">
        {/* Toolbar */}
        <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded">
            {viewOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onViewModeChange(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === opt.id
                    ? 'bg-white text-slate-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowVitGrid((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border transition-colors whitespace-nowrap shrink-0 ${
                showVitGrid
                  ? 'border-blue-600 bg-blue-50 text-blue-700 font-medium'
                  : 'border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
              <span>Patch 网格</span>
            </button>
            <button
              type="button"
              onClick={() => setZoom2x((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border transition-colors whitespace-nowrap shrink-0 ${
                zoom2x
                  ? 'border-blue-600 bg-blue-50 text-blue-700 font-medium'
                  : 'border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <ZoomIn className="w-3.5 h-3.5" />
              <span>{zoom2x ? '200% 检视' : '适配画布'}</span>
            </button>
            <button
              type="button"
              onClick={onDownloadJpeg}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>JPEG</span>
            </button>
            <button
              type="button"
              disabled={isExportingPack}
              onClick={onExportEvalPack}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              title="批量导出当前文案在全部预设下的 PNG + annotations.jsonl (ZIP)"
            >
              <Package className="w-3.5 h-3.5 text-slate-600" />
              <span>{isExportingPack ? '打包中…' : '导出评测包 (.zip)'}</span>
            </button>
          </div>
        </div>

        {/* Canvas Viewport */}
        <div
          className={`p-5 canvas-checkerboard overflow-auto flex items-center justify-center min-h-[340px] lg:min-h-[420px] relative ${
            redTeamFlags.length > 0 ? 'ring-1 ring-inset ring-amber-400/60' : ''
          }`}
        >
          {redTeamFlags.length > 0 && (
            <div className="absolute top-2.5 left-3 z-20 px-2 py-0.5 bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-800">
              红队管线视图：{redTeamFlags.join(' → ')}
            </div>
          )}

          {viewMode === 'split' && (
            <div
              ref={splitContainerRef}
              onPointerDown={(e) => {
                setIsDraggingSplit(true);
                updateSplitFromClientX(e.clientX);
              }}
              className={`relative select-none border border-slate-300 bg-white cursor-ew-resize overflow-hidden ${
                zoom2x ? 'w-[1640px] max-w-none shrink-0' : 'w-full max-w-[820px]'
              }`}
            >
              <canvas ref={displayPertRef} className="block w-full h-auto" />
              <div
                className="absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              >
                <canvas ref={displayOrigRef} className="block w-full h-auto" />
              </div>
              {vitGridOverlay}
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-blue-700"
                style={{ left: `${splitPct}%` }}
              >
                <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-6 h-10 bg-blue-700 text-white rounded-sm flex items-center justify-center text-[10px] font-mono">
                  ⇄
                </div>
              </div>
              <span className="pointer-events-none absolute bottom-2 left-2 px-1.5 py-0.5 bg-slate-900/75 text-white text-[10px] font-medium">
                原图
              </span>
              <span className="pointer-events-none absolute bottom-2 right-2 px-1.5 py-0.5 bg-blue-700/85 text-white text-[10px] font-medium">
                扰动后
              </span>
            </div>
          )}

          {viewMode === 'side_by_side' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full max-w-[1160px]">
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-600 flex items-center justify-between">
                  <span>无扰动原图</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {metrics.width}×{metrics.height}
                  </span>
                </div>
                <div className="border border-slate-300 bg-white overflow-hidden">
                  <canvas ref={displayOrigRef} className="block w-full h-auto" />
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-blue-700 flex items-center justify-between">
                  <span>扰动输出图</span>
                  <span className="font-mono tabular-nums text-slate-500">PSNR {psnrText} dB</span>
                </div>
                <div className="relative border border-blue-300 bg-white overflow-hidden">
                  <canvas ref={displayPertRef} className="block w-full h-auto" />
                  {vitGridOverlay}
                </div>
              </div>
            </div>
          )}

          {viewMode === 'perturbed' && (
            <div
              className={`relative border border-slate-300 bg-white overflow-hidden ${
                zoom2x ? 'w-[1640px] max-w-none shrink-0' : 'w-full max-w-[820px]'
              }`}
            >
              <canvas ref={displayPertRef} className="block w-full h-auto" />
              {vitGridOverlay}
            </div>
          )}

          {viewMode === 'diff' && (
            <div className="w-full max-w-[820px] space-y-2">
              <div className="relative border border-slate-700 bg-slate-950 overflow-hidden">
                <canvas ref={displayDiffRef} className="block w-full h-auto" />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-600">
                <span>绝对像素差热力图 |Perturbed − Original| × 6 增益放大</span>
                <div className="flex items-center gap-2 font-mono">
                  <span>0</span>
                  <div className="w-24 h-2 bg-gradient-to-r from-[#0f172a] via-[#1d8aed] to-[#f59e1b] border border-slate-300" />
                  <span>≥42</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Formula Readout Bar */}
        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3 flex-wrap font-mono text-slate-800">
            <span className="text-[11px] font-sans font-medium text-slate-500">当前管线摘要</span>
            <span>{formula.shortLabel}</span>
          </div>
          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
            seed={config.seed} · {metrics.width}×{metrics.height}px
          </span>
        </div>

        {/* 4-column Real Quantitative Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-slate-200 divide-y sm:divide-y-0 divide-x divide-slate-200">
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500">PSNR 保真度（非可读性真值）</div>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">{psnrText}</span>
              <span className="text-[11px] font-mono text-slate-400">dB</span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 truncate">{qualityHint}</div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500">SSIM 结构相似性</div>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                {metrics.ssim.toFixed(4)}
              </span>
              <span className="text-[11px] font-mono text-slate-400">/ 1.0</span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">仅衡量像素结构接近度</div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500">L∞ 最大单通道差</div>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">{metrics.linf}</span>
              <span className="text-[11px] font-mono text-slate-400">/ 255</span>
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
              MAD {metrics.mad.toFixed(2)}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500">变动像素占比 (Δ &gt; 3)</div>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                {metrics.approxChangedPct.toFixed(1)}
              </span>
              <span className="text-[11px] font-mono text-slate-400">%</span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">微断笔通常只需变动 2–8%</div>
          </div>
        </div>
      </div>

      {/* Live Multimodal Model Verification Panel */}
      <div className="bg-white border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">实时视觉模型实测 · 含标点错误率与改写率</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              调用服务端 <span className="font-mono">gemini-helium</span> 识别当前画布图像（含红队预处理后结果），自动拆解全文 CER、标点符号专属 CER 与 FaithC4 改写率。
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 mr-1 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={strictPunctMode}
                onChange={(e) => onStrictPunctModeChange(e.target.checked)}
                className="accent-blue-700"
              />
              <span>严格区分大小写与全半角标点</span>
            </label>
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded">
              <button
                type="button"
                onClick={() => setTestMode('ocr')}
                className={`px-2.5 py-1 text-xs rounded-sm whitespace-nowrap ${
                  testMode === 'ocr' ? 'bg-white text-slate-900 border border-slate-200 font-medium' : 'text-slate-600'
                }`}
              >
                逐字 OCR
              </button>
              <button
                type="button"
                onClick={() => setTestMode('describe')}
                className={`px-2.5 py-1 text-xs rounded-sm whitespace-nowrap ${
                  testMode === 'describe' ? 'bg-white text-slate-900 border border-slate-200 font-medium' : 'text-slate-600'
                }`}
              >
                物体描述
              </button>
            </div>
            <button
              type="button"
              disabled={isTesting}
              onClick={() => onRunLiveTest('clean', testMode)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded transition-colors whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>测干净基准</span>
            </button>
            <button
              type="button"
              disabled={isTesting}
              onClick={() => onRunLiveTest('perturbed', testMode)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded transition-colors whitespace-nowrap"
            >
              {isTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isTesting ? '识别中…' : '实测当前扰动图'}</span>
            </button>
          </div>
        </div>

        {testError && (
          <div className="px-3 py-2 bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{testError}</span>
          </div>
        )}

        {lastTestResult && !testError && (
          <div className="border-t border-slate-200 pt-3 grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            <div className="md:col-span-2 space-y-1.5">
              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                <span>测试对象：{lastTestResult.target === 'perturbed' ? '当前扰动图' : '无扰动原图'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{lastTestResult.model}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{lastTestResult.elapsedMs} ms</span>
              </div>
              <pre className="p-3 bg-slate-50 border border-slate-200 text-xs text-slate-900 font-mono whitespace-pre-wrap break-words leading-relaxed">
                {lastTestResult.text}
              </pre>
            </div>

            <div className="space-y-2.5 md:border-l md:border-slate-200 md:pl-4">
              {lastTestResult.verdict === 'blocked' && (
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>扰动生效（高错误率 / 无法辨认）</span>
                </div>
              )}
              {lastTestResult.verdict === 'partial' && (
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                  <AlertTriangle className="w-4 h-4" />
                  <span>部分识破（局部或标点出错）</span>
                </div>
              )}
              {lastTestResult.verdict === 'bypassed' && (
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                  <ShieldAlert className="w-4 h-4" />
                  <span>完全识破（模型恢复原文）</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-1">
                {lastTestResult.cer !== null && (
                  <div>
                    <div className="text-[11px] text-slate-500">全文 CER</div>
                    <div className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                      {lastTestResult.cer.toFixed(1)}%
                    </div>
                  </div>
                )}
                {lastTestResult.symbolCer !== null && (
                  <div>
                    <div className="text-[11px] text-slate-500">标点/符号 CER</div>
                    <div className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                      {lastTestResult.symbolCer.toFixed(1)}%
                    </div>
                  </div>
                )}
              </div>

              {lastTestResult.rewriteRate !== null && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-[11px] text-slate-500">FaithC4 暗中改写率</div>
                  <div className="text-sm font-semibold font-mono tabular-nums text-amber-700">
                    {lastTestResult.rewriteRate.toFixed(1)}% ({lastTestResult.rewriteCount}/{lastTestResult.alteredPositions} 处被改回原词)
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
