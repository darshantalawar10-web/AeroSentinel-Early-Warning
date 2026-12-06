export type PredictionSource = 'ml' | 'rule-fallback';

export type TrainingProvenance = 'synthetic' | 'historical' | 'not-applicable';

export interface PredictionModelMetadata {
  name: string;
  version: string;
  source: PredictionSource;
  syntheticTraining: boolean;
  trainingProvenance: TrainingProvenance;
  disclaimer: string;
  dataSource?: string;
  trainingRows?: number;
  featureCount?: number;
  sklearnVersion?: string | null;
  validationMetrics?: Record<string, unknown> | null;
}
