import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import { FlightDetailContent } from '@/src/components/domain/FlightDetailContent';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { EmptyState } from '@/src/components/ui/StateDisplay';

export const FlightDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { flights } = useAeroStore();

  const flight = flights.find((f) => f.id === id || f.flightNumber === id);

  return (
    <div className="space-y-4 max-w-4xl">
      <Link
        to="/flights"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Flight Network
      </Link>

      {flight ? (
        <PanelCard>
          <FlightDetailContent flight={flight} />
        </PanelCard>
      ) : (
        <EmptyState
          title="Flight Record Not Found"
          description={`No monitored flight matched identifier "${id}". Select a flight from the network map.`}
        />
      )}
    </div>
  );
};
