import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import { RiskDetailContent } from '@/src/components/domain/RiskDetailContent';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { EmptyState } from '@/src/components/ui/StateDisplay';

export const RiskDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { risks } = useAeroStore();

  const risk = risks.find((r) => r.id === id);

  return (
    <div className="space-y-4 max-w-4xl">
      <Link
        to="/risks"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Risk Intelligence
      </Link>

      {risk ? (
        <PanelCard>
          <RiskDetailContent risk={risk} />
        </PanelCard>
      ) : (
        <EmptyState
          title="Risk Event Not Found"
          description={`No operational risk matched identifier "${id}".`}
        />
      )}
    </div>
  );
};
