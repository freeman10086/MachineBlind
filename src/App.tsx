import { useCallback, useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import type {
  ActiveTab,
  AdvSpotCategory,
  BenchmarkRecord,
  HumanTestRecord,
  ImageMetrics,
  PerturbationConfig,
  SourceMode,
  TextConfig,
  ViewMode,
} from './lib/types';
import { ADVSPOT_CATEGORY_LABELS } from './lib/types';
import { BASE_PERTURBATION, DEFAULT_TEXT_CONFIG, PRESETS } from './lib/presets';
import {
  applyPerturbations,
  computeFaithfulnessMetrics,
  computeImageMetrics,
  formatFormulaSummary,
  renderDiffHeatmap,
  renderTextToCanvas,
  simulateRedTeamPipeline,
} from './lib/perturbationEngine';
import { buildZipBlob, dataUrlToUint8Array, type ZipEntry } from './lib/zipBuilder';
import { ParameterPanel } from './components/ParameterPanel';
import { InspectionStage, type LiveTestResult } from './components/InspectionStage';
import { HumanTestView } from './components/HumanTestView';
import { ResearchBriefView } from './components/ResearchBriefView';
import { BenchmarkLogView } from './components/BenchmarkLogView';
import { PythonScriptModal } from './components/PythonScriptModal';

const BENCHMARK_STORAGE_KEY = 'waveshield_lab_benchmarks_v2';
const HUMAN_STORAGE_KEY = 'waveshield_lab_human_v1';

function loadArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('lab');
  const [sourceMode, setSourceMode] = useState<SourceMode>('text');
  const [textConfig, setTextConfig] = useState<TextConfig>(DEFAULT_TEXT_CONFIG);
  const [uploadedImageEl, setUploadedImageEl] = useState<HTMLImageElement | null>(null);
  const [uploadedImageName, setUploadedImageName] = useState<string | null>(null);

  const [config, setConfig] = useState<PerturbationConfig>(() => ({
    ...BASE_PERTURBATION,
    ...(PRESETS.find((p) => p.id === 'connection_breaker_cjk')?.patch ?? {}),
  }));
  const [activePresetId, setActivePresetId] = useState<string | null>('connection_breaker_cjk');
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [strictPunctMode, setStrictPunctMode] = useState(true);
  const [scriptModalOpen, setScriptModalOpen] = useState(false);
  const [isExportingPack, setIsExportingPack] = useState(false);

  const [metrics, setMetrics] = useState<ImageMetrics>({
    psnrDb: null,
    ssim: 1,
    linf: 0,
    mad: 0,
    width: DEFAULT_TEXT_CONFIG.width,
    height: DEFAULT_TEXT_CONFIG.height,
    approxChangedPct: 0,
  });
  const [renderVersion, setRenderVersion] = useState(0);

  const [isTesting, setIsTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [lastTestResult, setLastTestResult] = useState<LiveTestResult | null>(null);

  const [benchmarks, setBenchmarks] = useState<BenchmarkRecord[]>(() =>
    loadArray<BenchmarkRecord>(BENCHMARK_STORAGE_KEY)
  );
  const [humanRecords, setHumanRecords] = useState<HumanTestRecord[]>(() =>
    loadArray<HumanTestRecord>(HUMAN_STORAGE_KEY)
  );

  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const perturbedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const diffCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderRunRef = useRef(0);

  useEffect(() => {
    try {
      localStorage.setItem(BENCHMARK_STORAGE_KEY, JSON.stringify(benchmarks));
    } catch {
      // Storage quota ignored
    }
  }, [benchmarks]);

  useEffect(() => {
    try {
      localStorage.setItem(HUMAN_STORAGE_KEY, JSON.stringify(humanRecords));
    } catch {
      // Storage quota ignored
    }
  }, [humanRecords]);

  const ensureCanvases = () => {
    if (!sourceCanvasRef.current) sourceCanvasRef.current = document.createElement('canvas');
    if (!perturbedCanvasRef.current) perturbedCanvasRef.current = document.createElement('canvas');
    if (!diffCanvasRef.current) diffCanvasRef.current = document.createElement('canvas');
  };

  const renderBaseSourceTo = useCallback(
    (target: HTMLCanvasElement, applyTypoJitter = true) => {
      if (sourceMode === 'text') {
        renderTextToCanvas(target, textConfig, config.seed, applyTypoJitter);
      } else if (uploadedImageEl) {
        const maxDim = 1024;
        const ratio = Math.min(1, maxDim / Math.max(uploadedImageEl.naturalWidth, uploadedImageEl.naturalHeight));
        const tw = Math.max(64, Math.round(uploadedImageEl.naturalWidth * ratio));
        const th = Math.max(64, Math.round(uploadedImageEl.naturalHeight * ratio));
        target.width = tw;
        target.height = th;
        const ctx = target.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, tw, th);
          ctx.drawImage(uploadedImageEl, 0, 0, tw, th);
        }
      } else {
        renderTextToCanvas(
          target,
          {
            ...textConfig,
            content: '请上传本地 PNG / JPG / WebP 图片\n或切换回「生成测试文字」模式',
            fontSize: 28,
          },
          config.seed,
          false
        );
      }
    },
    [sourceMode, textConfig, uploadedImageEl, config.seed]
  );

  const runPipeline = useCallback(async () => {
    ensureCanvases();
    const runId = ++renderRunRef.current;
    const srcCanvas = sourceCanvasRef.current!;
    const pertCanvas = perturbedCanvasRef.current!;
    const diffCanvas = diffCanvasRef.current!;

    // Clean source canvas (no per-char jitter) for baseline comparison
    renderBaseSourceTo(srcCanvas, false);

    // Perturbed source canvas (applies AIRRI typography jitter when in text mode)
    const jitteredSource = document.createElement('canvas');
    renderBaseSourceTo(jitteredSource, true);

    const tempTarget = document.createElement('canvas');
    applyPerturbations(jitteredSource, tempTarget, config);

    const finalCanvas = await simulateRedTeamPipeline(tempTarget, config);
    if (runId !== renderRunRef.current) return;

    pertCanvas.width = finalCanvas.width;
    pertCanvas.height = finalCanvas.height;
    const pCtx = pertCanvas.getContext('2d', { willReadFrequently: true });
    if (pCtx) {
      pCtx.clearRect(0, 0, pertCanvas.width, pertCanvas.height);
      pCtx.drawImage(finalCanvas, 0, 0);
    }

    renderDiffHeatmap(srcCanvas, pertCanvas, diffCanvas, 6);
    const nextMetrics = computeImageMetrics(srcCanvas, pertCanvas);

    if (runId !== renderRunRef.current) return;
    setMetrics(nextMetrics);
    setRenderVersion((v) => v + 1);
  }, [renderBaseSourceTo, config]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      void runPipeline();
    });
    return () => cancelAnimationFrame(raf);
  }, [runPipeline]);

  useEffect(() => {
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        void runPipeline();
      });
    }
  }, [runPipeline]);

  const handleConfigChange = (next: PerturbationConfig) => {
    setActivePresetId(null);
    setConfig(next);
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setConfig({ ...BASE_PERTURBATION, ...preset.patch });
  };

  const handleReset = () => {
    setActivePresetId('baseline');
    setConfig({ ...BASE_PERTURBATION });
    setTextConfig((prev) => ({
      ...prev,
      charOpacityJitter: 0,
      baselineJitter: 0,
      wordSpacingJitter: 0,
    }));
  };

  const handleUploadImage = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        setUploadedImageEl(img);
        setUploadedImageName(file.name);
        setSourceMode('image');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadPng = () => {
    const canvas = perturbedCanvasRef.current;
    if (!canvas || canvas.width === 0) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `waveshield-${activePresetId ?? 'custom'}.png`;
    a.click();
  };

  const handleDownloadJpeg = () => {
    const canvas = perturbedCanvasRef.current;
    if (!canvas || canvas.width === 0) return;
    const quality = config.simulatePlatformPipeline ? config.simJpegQuality / 100 : 0.82;
    const url = canvas.toDataURL('image/jpeg', quality);
    const a = document.createElement('a');
    a.href = url;
    a.download = `waveshield-${activePresetId ?? 'custom'}-q${Math.round(quality * 100)}.jpg`;
    a.click();
  };

  const activePreset = PRESETS.find((p) => p.id === activePresetId);
  const currentPresetName = activePreset?.name ?? '自定义参数组合';
  const currentAdvSpotCategory: AdvSpotCategory =
    activePreset?.advSpotCategory ??
    (config.cbStrength > 0
      ? 'glyph_variation'
      : config.stripeOpacity > 0 || config.interferenceLines > 0
        ? 'contextual_blending'
        : config.gratingAmp > 0
          ? 'visual_encoding'
          : config.waveMode !== 'none' || config.elasticAmp > 0
            ? 'spatial_manipulation'
            : 'imaging_degradation');

  /** Export a ready-to-run AdvSpot-aligned evaluation pack (.zip with PNGs + annotations.jsonl) */
  const handleExportEvalPack = async () => {
    setIsExportingPack(true);
    try {
      const encoder = new TextEncoder();
      const entries: ZipEntry[] = [];
      const jsonlLines: string[] = [];

      const cleanBase = document.createElement('canvas');
      renderBaseSourceTo(cleanBase, false);

      for (let i = 0; i < PRESETS.length; i++) {
        const preset = PRESETS[i];
        const presetCfg: PerturbationConfig = { ...BASE_PERTURBATION, ...preset.patch, seed: config.seed };
        const tempOut = document.createElement('canvas');
        applyPerturbations(cleanBase, tempOut, presetCfg);
        const finalOut = await simulateRedTeamPipeline(tempOut, presetCfg);

        const imgMetrics = computeImageMetrics(cleanBase, finalOut);
        const fileName = `images/${String(i + 1).padStart(2, '0')}_${preset.id}.png`;
        const dataUrl = finalOut.toDataURL('image/png');
        entries.push({ name: fileName, data: dataUrlToUint8Array(dataUrl) });

        jsonlLines.push(
          JSON.stringify({
            id: `ws_${String(i + 1).padStart(2, '0')}_${preset.id}`,
            image: fileName,
            preset_name: preset.name,
            advspot_category: ADVSPOT_CATEGORY_LABELS[preset.advSpotCategory],
            ground_truth: sourceMode === 'text' ? textConfig.content : '',
            canonical_text: sourceMode === 'text' && textConfig.isConfusablePair ? textConfig.canonicalContent : null,
            formula_summary: formatFormulaSummary(presetCfg).shortLabel,
            psnr_db: imgMetrics.psnrDb === null ? null : Number(imgMetrics.psnrDb.toFixed(2)),
            ssim: Number(imgMetrics.ssim.toFixed(4)),
            linf: imgMetrics.linf,
            seed: presetCfg.seed,
            width: imgMetrics.width,
            height: imgMetrics.height,
          })
        );
      }

      entries.push({
        name: 'annotations.jsonl',
        data: encoder.encode(`${jsonlLines.join('\n')}\n`),
      });
      entries.push({
        name: 'README.txt',
        data: encoder.encode(
          [
            'WaveShield Lab Evaluation Pack',
            '==============================',
            '1. images/*.png        - Generated baseline + adversarial perturbation samples.',
            '2. annotations.jsonl   - AdvSpot-style categories, ground_truth, optional canonical_text (for FaithC4 rewrite rate), and pixel metrics.',
            '3. Recommended usage   - Feed directly into VLMEvalKit, PaddleOCR, EasyOCR, Tesseract, or custom Qwen-VL/Gemini/GPT evaluation scripts.',
          ].join('\n')
        ),
      });

      const blob = buildZipBlob(entries);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `waveshield-eval-pack-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsExportingPack(false);
    }
  };

  const handleRunLiveTest = async (target: 'perturbed' | 'clean', mode: 'ocr' | 'describe') => {
    const canvas = target === 'perturbed' ? perturbedCanvasRef.current : sourceCanvasRef.current;
    if (!canvas || canvas.width === 0) return;

    setIsTesting(true);
    setTestError(null);

    try {
      const mimeType =
        target === 'perturbed' && config.simulatePlatformPipeline ? 'image/jpeg' : 'image/png';
      const dataUrl =
        mimeType === 'image/jpeg'
          ? canvas.toDataURL('image/jpeg', config.simJpegQuality / 100)
          : canvas.toDataURL('image/png');

      const resp = await fetch('/api/ocr-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: dataUrl, mimeType, mode }),
      });

      const payload = await resp.json();
      if (!resp.ok) {
        throw new Error(payload?.error || `HTTP ${resp.status}`);
      }

      const recognizedText: string = payload.text || '[无法识别]';
      const gt = sourceMode === 'text' && mode === 'ocr' ? textConfig.content.trim() : '';
      const canonical =
        sourceMode === 'text' && mode === 'ocr' && textConfig.isConfusablePair
          ? textConfig.canonicalContent.trim()
          : '';

      const fm = gt
        ? computeFaithfulnessMetrics(gt, recognizedText, canonical || undefined, strictPunctMode)
        : null;

      let verdict: LiveTestResult['verdict'] = 'bypassed';
      if (recognizedText === '[无法识别]') {
        verdict = 'blocked';
      } else if (fm) {
        if (fm.cer >= 60) verdict = 'blocked';
        else if (fm.cer >= 15 || (fm.symbolCer !== null && fm.symbolCer >= 25)) verdict = 'partial';
        else verdict = 'bypassed';
      }

      const result: LiveTestResult = {
        target,
        mode,
        text: recognizedText,
        cer: fm ? fm.cer : null,
        symbolCer: fm ? fm.symbolCer : null,
        rewriteRate: fm ? fm.rewriteRate : null,
        rewriteCount: fm ? fm.rewriteCount : 0,
        alteredPositions: fm ? fm.alteredPositions : 0,
        elapsedMs: payload.elapsedMs ?? 0,
        model: payload.model ?? 'gemini-helium',
        verdict,
      };
      setLastTestResult(result);

      const formula = formatFormulaSummary(config);
      const redTeamActive = config.simDenoise || config.simSharpen || config.simGrayBinarize;
      const record: BenchmarkRecord = {
        id: `gem_${Date.now()}`,
        createdAt: new Date().toISOString(),
        modelName: result.model,
        sourceLabel:
          target === 'clean'
            ? '干净基准原图'
            : redTeamActive || config.simulatePlatformPipeline
              ? '红队清洗/压缩后'
              : '扰动后 PNG',
        groundTruth: gt,
        canonicalText: canonical || undefined,
        recognizedText,
        cer: result.cer,
        symbolCer: result.symbolCer,
        rewriteRate: result.rewriteRate,
        advSpotCategory: target === 'clean' ? 'clean_baseline' : currentAdvSpotCategory,
        presetId: target === 'clean' ? 'baseline' : activePresetId ?? 'current_custom',
        presetName: target === 'clean' ? '无扰动原图（干净基准）' : currentPresetName,
        formulaSummary: target === 'clean' ? '无扰动基准' : formula.shortLabel,
        psnrDb: target === 'clean' ? null : metrics.psnrDb,
        ssim: target === 'clean' ? 1 : metrics.ssim,
        linf: target === 'clean' ? 0 : metrics.linf,
        simulatedCompression: target === 'perturbed' && config.simulatePlatformPipeline,
        redTeamActive: target === 'perturbed' && redTeamActive,
        elapsedMs: result.elapsedMs,
        origin: 'live_gemini',
        verdict,
      };
      setBenchmarks((prev) => [record, ...prev]);
    } catch (err: unknown) {
      setTestError(err instanceof Error ? err.message : '识别请求失败，请检查服务端状态。');
    } finally {
      setIsTesting(false);
    }
  };

  const handleTryPresetFromResearch = (presetId: string) => {
    handleApplyPreset(presetId);
    setActiveTab('lab');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => setActiveTab('lab')}
          className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          WaveShield Lab
        </button>

        <nav className="flex items-center gap-5 sm:gap-7 text-xs sm:text-[13px] overflow-x-auto no-scrollbar">
          {(
            [
              ['lab', '实验工作台'],
              ['human_test', `人类盲测${humanRecords.length > 0 ? ` (${humanRecords.length})` : ''}`],
              ['benchmarks', `评测与导出${benchmarks.length > 0 ? ` (${benchmarks.length})` : ''}`],
              ['research', '原理与文献'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                activeTab === id
                  ? 'border-blue-700 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900 font-medium'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>导出 PNG</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-6">
        {activeTab === 'lab' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-1">
              <div>
                <h1 className="text-lg font-semibold tracking-tight text-slate-900">
                  中英文与标点特殊字符 · 反 OCR / VLM 感知差距实验台
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  融合 AURA 拓扑微断笔、AIRRI 排版/条纹扰动、FaithC4 标点与改写率对照、红队去噪/二值化测试，以及 AdvSpot 格式 ZIP 评测包导出。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('human_test')}
                className="text-xs font-medium text-blue-700 hover:text-blue-900 underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                去做定时人类盲测并绘制 Pareto 图 →
              </button>
            </div>

            <div className="flex flex-col lg:flex-row gap-5 items-start">
              <ParameterPanel
                sourceMode={sourceMode}
                onSourceModeChange={setSourceMode}
                textConfig={textConfig}
                onTextConfigChange={setTextConfig}
                uploadedImageName={uploadedImageName}
                onUploadImage={handleUploadImage}
                config={config}
                onConfigChange={handleConfigChange}
                activePresetId={activePresetId}
                onApplyPreset={handleApplyPreset}
                onReset={handleReset}
                onOpenScriptModal={() => setScriptModalOpen(true)}
              />

              <InspectionStage
                sourceMode={sourceMode}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                config={config}
                metrics={metrics}
                sourceCanvasRef={sourceCanvasRef}
                perturbedCanvasRef={perturbedCanvasRef}
                diffCanvasRef={diffCanvasRef}
                renderVersion={renderVersion}
                onDownloadJpeg={handleDownloadJpeg}
                onExportEvalPack={() => void handleExportEvalPack()}
                isExportingPack={isExportingPack}
                strictPunctMode={strictPunctMode}
                onStrictPunctModeChange={setStrictPunctMode}
                isTesting={isTesting}
                testError={testError}
                lastTestResult={lastTestResult}
                onRunLiveTest={handleRunLiveTest}
              />
            </div>
          </div>
        )}

        {activeTab === 'human_test' && (
          <HumanTestView
            textConfig={textConfig}
            currentConfig={config}
            currentPresetId={activePresetId}
            humanRecords={humanRecords}
            machineRecords={benchmarks}
            onAddHumanRecord={(rec) => setHumanRecords((prev) => [rec, ...prev])}
            onDeleteHumanRecord={(id) => setHumanRecords((prev) => prev.filter((r) => r.id !== id))}
            onClearHumanRecords={() => setHumanRecords([])}
          />
        )}

        {activeTab === 'benchmarks' && (
          <BenchmarkLogView
            records={benchmarks}
            onAddManualRecord={(rec) => setBenchmarks((prev) => [rec, ...prev])}
            onDeleteRecord={(id) => setBenchmarks((prev) => prev.filter((r) => r.id !== id))}
            onClearAll={() => setBenchmarks([])}
            onExportEvalPack={() => void handleExportEvalPack()}
            isExportingPack={isExportingPack}
            currentGroundTruth={sourceMode === 'text' ? textConfig.content : ''}
            currentCanonicalText={
              sourceMode === 'text' && textConfig.isConfusablePair ? textConfig.canonicalContent : ''
            }
            currentConfig={config}
            currentMetrics={metrics}
            currentPresetId={activePresetId}
            currentPresetName={currentPresetName}
            currentAdvSpotCategory={currentAdvSpotCategory}
          />
        )}

        {activeTab === 'research' && <ResearchBriefView onTryPreset={handleTryPresetFromResearch} />}
      </main>

      <PythonScriptModal
        open={scriptModalOpen}
        config={config}
        onClose={() => setScriptModalOpen(false)}
      />
    </div>
  );
}
