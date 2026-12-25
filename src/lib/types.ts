export type SourceMode = 'text' | 'image';

export type WaveMode = 'none' | 'classic_x_sin' | 'horizontal' | 'vertical' | 'dual';

export type InterpolationMode = 'bilinear' | 'nearest';

export type ViewMode = 'split' | 'side_by_side' | 'perturbed' | 'diff';

export type BackgroundStyle = 'white' | 'paper' | 'subtle_grid' | 'low_contrast';

export type AdvSpotCategory =
  | 'clean_baseline'
  | 'spatial_manipulation'
  | 'glyph_variation'
  | 'visual_encoding'
  | 'contextual_blending'
  | 'imaging_degradation';

export const ADVSPOT_CATEGORY_LABELS: Record<AdvSpotCategory, string> = {
  clean_baseline: 'Clean Baseline',
  spatial_manipulation: 'Spatial Manipulation',
  glyph_variation: 'Glyph Variation',
  visual_encoding: 'Visual Encoding',
  contextual_blending: 'Contextual Blending',
  imaging_degradation: 'Imaging Degradation',
};

export interface TextConfig {
  content: string;
  /** Optional canonical/expected text for FaithC4-style Rewrite Rate evaluation */
  canonicalContent: string;
  isConfusablePair: boolean;
  fontSize: number;
  letterSpacing: number;
  lineHeight: number;
  fontWeight: '400' | '600' | '700';
  textColor: string;
  bgColor: string;
  bgStyle: BackgroundStyle;
  width: number;
  height: number;
  /** AIRRI-inspired per-character typography jitter */
  charOpacityJitter: number; // 0..0.75 (reduces individual glyph opacity randomly)
  baselineJitter: number; // 0..10 px vertical bounce per char
  wordSpacingJitter: number; // 0..8 px extra horizontal spacing jitter
}

export interface PerturbationConfig {
  // 1. Sinusoidal geometric warp
  waveMode: WaveMode;
  waveAmp: number; // px
  waveFreq: number; // cycles per 100px
  wavePhase: number; // degrees
  classicRawFormula: boolean;
  interpolation: InterpolationMode;

  // 2. Elastic distortion
  elasticAmp: number; // px
  elasticScale: number; // px wavelength

  // 3. AURA-inspired Gestalt ConnectionBreaker (topology-aware micro-gaps)
  cbStrength: number; // 0..100 (0 = off, probability/frequency of micro-gaps on ink strokes)
  cbGapRadius: number; // 1..4 px gap size
  cbPreferJunctions: boolean; // bias cuts toward stroke crossings/thin bridges

  // 4. AIRRI-inspired Stripe Overlay
  stripeOpacity: number; // 0..0.75
  stripePeriod: number; // 6..28 px
  stripeAngle: 'horizontal' | 'diagonal';

  // 5. ViT Patch & high-frequency grating
  gratingAmp: number; // 0..48
  gratingPeriod: number; // 2..32 px
  gratingMode: 'checker' | 'stripes_h' | 'stripes_v' | 'diagonal';

  // 6. Pixel L-inf bounded noise
  noiseEpsilon: number; // 0..48
  noiseKind: 'uniform' | 'gaussian';

  // 7. RGB channel split & chromatic shift
  rgbShiftX: number; // 0..8 px
  rgbShiftY: number; // 0..4 px

  // 8. Anti-OCR structural occlusion & decoy
  interferenceLines: number; // 0..24 curves
  strokeBreaks: number; // 0..30 random cuts
  decoyChars: number; // 0..36 translucent random chars
  contrastRatio: number; // 25..100%
  seed: number;

  // 9. Post-processing & Red-Team preprocessing simulation
  simulatePlatformPipeline: boolean;
  simDownscale: number; // 40..100%
  simJpegQuality: number; // 20..95
  simGrayBinarize: boolean; // adaptive Otsu-like binarization
  simDenoise: boolean; // 3x3 smoothing/box denoise
  simSharpen: boolean; // unsharp mask kernel
}

export interface ImageMetrics {
  psnrDb: number | null;
  ssim: number;
  linf: number;
  mad: number;
  width: number;
  height: number;
  approxChangedPct: number;
}

export interface FaithfulnessMetrics {
  cer: number; // total CER (%)
  symbolCer: number | null; // punctuation & special character CER (%)
  symbolCount: number;
  rewriteRate: number | null; // % of intentionally perturbed chars silently reverted to canonical
  rewriteCount: number;
  alteredPositions: number;
  casePunctNote: string;
}

export interface PresetDefinition {
  id: string;
  name: string;
  subtitle: string;
  targetNote: string;
  advSpotCategory: AdvSpotCategory;
  patch: Partial<PerturbationConfig>;
}

export interface BenchmarkRecord {
  id: string;
  createdAt: string;
  modelName: string;
  sourceLabel: string;
  groundTruth: string;
  canonicalText?: string;
  recognizedText: string;
  cer: number | null;
  symbolCer?: number | null;
  rewriteRate?: number | null;
  advSpotCategory: AdvSpotCategory;
  presetId?: string;
  presetName: string;
  formulaSummary: string;
  psnrDb: number | null;
  ssim: number;
  linf: number;
  simulatedCompression: boolean;
  redTeamActive?: boolean;
  elapsedMs?: number;
  origin: 'live_gemini' | 'manual';
  verdict: 'blocked' | 'partial' | 'bypassed';
  notes?: string;
}

export interface HumanTestRecord {
  id: string;
  createdAt: string;
  presetId: string;
  presetName: string;
  advSpotCategory: AdvSpotCategory;
  groundTruth: string;
  typedText: string;
  humanCer: number;
  humanAccuracy: number; // max(0, 100 - humanCer)
  symbolCer: number | null;
  elapsedMs: number;
  msPerChar: number;
  psnrDb: number | null;
  ssim: number;
}

export type ActiveTab = 'lab' | 'human_test' | 'benchmarks' | 'research';
