import Capture from '@/features/capture/Capture';
import { identifyAvailable } from '@/server/recognition/model';
export const dynamic = 'force-dynamic';
export default function CapturePage() {
  const enabled = identifyAvailable();
  return <Capture enabled={enabled} />;
}
