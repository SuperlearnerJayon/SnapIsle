import { subjectCheckEnabled } from '@/server/recognition/check-photo';
import Capture from '@/features/capture/Capture';
export const dynamic = 'force-dynamic';
export default function CapturePage() {
  const provider = process.env.SNAPISLE_IDENTIFY_PROVIDER ?? 'deepseek';
  const enabled = provider === 'openai' ? !!process.env.OPENAI_API_KEY : !!process.env.DEEPSEEK_API_KEY;
  return <Capture enabled={enabled} checkSubject={subjectCheckEnabled()} />;
}
