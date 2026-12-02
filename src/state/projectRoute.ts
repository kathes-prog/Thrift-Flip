import type { Project } from '@/model/types';

export function projectRoute(project: Project) {
  if (project.sources.length > 0) return '/garment-map';
  return project.mode ? '/studio' : '/new-garment';
}
