'use client';
import { useParams } from 'next/navigation';
import { PrivateDetail } from '@/features/entity/PrivateDetail';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <PrivateDetail key={id} id={id} />;
}
