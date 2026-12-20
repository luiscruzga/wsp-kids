import { Badge } from '@/components/ui';
import type { StudyPackSummary } from '@/lib/api-types';

export function statusBadge(s: StudyPackSummary['status']) {
  switch (s) {
    case 'generating':
      return <Badge label="Creando juegos…" tone="warning" />;
    case 'draft':
      return <Badge label="Borrador" tone="neutral" />;
    case 'published':
      return <Badge label="Publicado" tone="success" />;
    default:
      return <Badge label="No se pudo crear" tone="danger" />;
  }
}
