ALTER TABLE "prediction_records"
ADD COLUMN "trainingProvenance" TEXT NOT NULL DEFAULT 'unknown';

UPDATE "prediction_records"
SET
    "trainingProvenance" = CASE
        WHEN "source" = 'rule-fallback' THEN 'not-applicable'
        WHEN "syntheticTraining" THEN 'synthetic'
        ELSE 'unknown'
    END,
    "syntheticTraining" = CASE
        WHEN "source" = 'rule-fallback' THEN false
        ELSE "syntheticTraining"
    END;

ALTER TABLE "prediction_records"
ALTER COLUMN "syntheticTraining" SET DEFAULT false;
