import { subjectCheckEnabled } from '@/server/recognition/check-photo';
import { visionEnabled } from '@/server/recognition/model';
import Capture from '@/features/capture/Capture';
export const dynamic = 'force-dynamic';
export default function CapturePage() {
  const enabled = visionEnabled();
  return <Capture enabled={enabled} canTrace={enabled} checkSubject={subjectCheckEnabled()} />;
}
