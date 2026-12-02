import { uuid } from 'expo';
import { Directory, File, Paths } from 'expo-file-system';

import { SCHEMA_VERSION, type Project } from '@/model/types';

import { PROJECT_FILE } from './paths';

export interface ProjectMetadata {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  // Future shared material reservations could commit fabric on completion.
  status: 'draft' | 'completed';
}

type MetadataChanges = Partial<Pick<ProjectMetadata, 'name' | 'status'>>;

function projectDirectory() {
  return new Directory(Paths.document, 'projects');
}

function payloadFile(directory: Directory, id: string) {
  return new File(directory, `project-${encodeURIComponent(id)}.json`);
}

function backupFile(file: File) {
  return new File(`${file.uri}.bak`);
}

function readJson(file: File): unknown {
  const saved = file.exists ? file : backupFile(file);
  return saved.exists ? JSON.parse(saved.textSync()) : null;
}

function writeJson(file: File, value: unknown) {
  const temporary = new File(`${file.uri}.tmp`);
  const backup = backupFile(file);
  const contents = JSON.stringify(value);
  if (temporary.exists) temporary.delete();
  temporary.create();
  temporary.writeSync(contents);
  if (file.exists) new File(file.uri).moveSync(backup, { overwrite: true });
  // Reads fall back to the backup if the app exits before this move.
  temporary.moveSync(file);
}

function readProject(file: File, id?: string): Project | null {
  const project = readJson(file) as Project | null;
  if (project === null) return null;
  if (
    project.schemaVersion !== SCHEMA_VERSION ||
    typeof project.id !== 'string' ||
    !project.id ||
    (id !== undefined && project.id !== id) ||
    !Array.isArray(project.sources) ||
    !Array.isArray(project.pieces)
  ) {
    throw new Error('Unsupported or invalid project file.');
  }
  return project;
}

function newMetadata(id: string, name: string): ProjectMetadata {
  const now = new Date().toISOString();
  return { id, name, createdAt: now, updatedAt: now, status: 'draft' };
}

function openStore() {
  const directory = projectDirectory();
  directory.create({ idempotent: true });
  const index = new File(directory, 'index.json');
  const saved = readJson(index);
  if (Array.isArray(saved)) return { directory, index, projects: saved as ProjectMetadata[] };
  if (saved !== null || index.exists || backupFile(index).exists) {
    throw new Error('Invalid project index.');
  }

  const legacyFile = new File(Paths.document, PROJECT_FILE);
  const legacy = readProject(legacyFile);
  const projects = legacy ? [newMetadata(legacy.id, 'Untitled Flip')] : [];
  if (legacy) writeJson(payloadFile(directory, legacy.id), legacy);
  writeJson(index, projects);
  // The committed index prevents re-import if removing the legacy file fails.
  if (legacyFile.exists) {
    try {
      legacyFile.delete();
    } catch (error) {
      console.warn('Could not remove the migrated legacy save', error);
    }
  }
  return { directory, index, projects };
}

export function listProjects(): ProjectMetadata[] {
  return openStore().projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function createProject(seed?: Project) {
  const { directory, index, projects } = openStore();
  const id = uuid.v4();
  const project: Project = seed
    ? { ...seed, id }
    : { id, schemaVersion: SCHEMA_VERSION, sources: [], pieces: [], mode: null };
  const metadata = newMetadata(id, 'Untitled Flip');
  writeJson(payloadFile(directory, id), project);
  writeJson(index, [...projects, metadata]);
  return { project, metadata };
}

export function loadProject(id: string): Project | null {
  const { directory, projects } = openStore();
  if (!projects.some((metadata) => metadata.id === id)) return null;
  return readProject(payloadFile(directory, id), id);
}

export function saveProject(project: Project, changes: MetadataChanges = {}): ProjectMetadata {
  const { directory, index, projects } = openStore();
  const metadata = updatedMetadata(projects, project.id, changes);
  writeJson(payloadFile(directory, project.id), project);
  writeMetadata(index, projects, metadata);
  return metadata;
}

function updatedMetadata(projects: ProjectMetadata[], id: string, changes: MetadataChanges) {
  const existing = projects.find((metadata) => metadata.id === id);
  if (!existing) throw new Error('Project could not be found.');
  const name = changes.name === undefined ? existing.name : changes.name.trim();
  if (!name) throw new Error('Enter a project name.');
  return { ...existing, ...changes, name, updatedAt: new Date().toISOString() };
}

function writeMetadata(index: File, projects: ProjectMetadata[], metadata: ProjectMetadata) {
  writeJson(
    index,
    projects.map((project) => (project.id === metadata.id ? metadata : project)),
  );
}

export function updateProjectMetadata(id: string, changes: MetadataChanges): ProjectMetadata {
  const { index, projects } = openStore();
  const metadata = updatedMetadata(projects, id, changes);
  writeMetadata(index, projects, metadata);
  return metadata;
}

export function deleteProject(id: string): void {
  const { directory, index, projects } = openStore();
  writeJson(
    index,
    projects.filter((metadata) => metadata.id !== id),
  );
  const payload = payloadFile(directory, id);
  for (const file of [payload, backupFile(payload), new File(`${payload.uri}.tmp`)]) {
    if (file.exists) file.delete();
  }
}
