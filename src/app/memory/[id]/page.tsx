import { PrivateDetail } from '@/features/entity/PrivateDetail';
import { visionEnabled } from '@/server/recognition/model';

export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const enabled = visionEnabled();
  return <PrivateDetail key={id} id={id} canTrace={enabled} canName={enabled} />;
}
