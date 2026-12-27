import { visionEnabled } from '@/server/recognition/model';
import ArchivePage from './Archive';

export default function Page() {
  return <ArchivePage vision={visionEnabled()} />;
}
