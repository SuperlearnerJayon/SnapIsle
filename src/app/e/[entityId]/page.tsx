'use client';
import { Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { EntityDetail } from '@/features/entity/EntityCard';
import { Loading } from '@/ui/common';

function ArchivePage() {
  const { entityId } = useParams<{ entityId: string }>();
  const params = useSearchParams();
  const selected = params.get('contribution');
  return (
    <EntityDetail
      key={JSON.stringify([entityId, selected])}
      id={entityId}
      contribution={selected}
      from={params.get('from')}
    />
  );
}

export default function Page() {
  return <Suspense fallback={<Loading />}><ArchivePage /></Suspense>;
}
