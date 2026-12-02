import { presets } from '@/fixtures/presets';
import { SCHEMA_VERSION } from '@/model/types';
import { initHistory, rootReducer } from '@/state/reducer';

import {
  createProject,
  deleteProject,
  listProjects,
  loadProject,
  saveProject,
  updateProjectMetadata,
} from '../projectStore';

const mockFiles = new Map<string, string>();
let mockFailMoveTo: string | undefined;

jest.mock('expo-file-system', () => {
  class Directory {
    uri: string;

    constructor(parent: string, name: string) {
      this.uri = `${parent}/${name}`;
    }

    create() {}
  }

  class File {
    uri: string;

    constructor(parent: string | Directory, name?: string) {
      const base = typeof parent === 'string' ? parent : parent.uri;
      this.uri = name ? `${base}/${name}` : base;
    }

    get exists() {
      return mockFiles.has(this.uri);
    }

    create() {
      mockFiles.set(this.uri, '');
    }

    delete() {
      mockFiles.delete(this.uri);
    }

    textSync() {
      return mockFiles.get(this.uri);
    }

    writeSync(contents: string) {
      mockFiles.set(this.uri, contents);
    }

    moveSync(destination: File, options?: { overwrite: boolean }) {
      if (destination.uri === mockFailMoveTo) throw new Error('Simulated move failure');
      if (destination.exists && !options?.overwrite) throw new Error('File already exists');
      mockFiles.set(destination.uri, this.textSync()!);
      this.delete();
      this.uri = destination.uri;
    }
  }

  return { Directory, File, Paths: { document: 'documents' } };
});

const legacyPath = 'documents/project.json';
const indexPath = 'documents/projects/index.json';

beforeEach(() => {
  mockFiles.clear();
  mockFailMoveTo = undefined;
});

function preset(id: string) {
  const entry = presets.find((option) => option.id === id);
  if (!entry) throw new Error(`Unknown preset ${id}`);
  return entry.make();
}

test('two new projects receive distinct IDs and start with empty inventories', () => {
  const first = createProject();
  const second = createProject();
  expect(first.project.id).not.toBe(second.project.id);
  for (const { project, metadata } of [first, second]) {
    expect(project).toMatchObject({ sources: [], pieces: [], mode: null });
    expect(metadata).toMatchObject({ id: project.id, name: 'Untitled Flip', status: 'draft' });
  }
  expect(listProjects()).toHaveLength(2);
  expect(JSON.parse(mockFiles.get(indexPath)!)).toEqual([first.metadata, second.metadata]);
});

test('saves and loads each project independently', () => {
  const { project: first } = createProject(preset('jeans'));
  const { project: second } = createProject(preset('jeans-second'));
  const updatedFirst = { ...first, mode: { kind: 'freestyle' as const } };
  const updatedSecond = { ...second, pieces: second.pieces.slice(1) };
  saveProject(updatedFirst);
  saveProject(updatedSecond);
  expect(loadProject(first.id)).toEqual(updatedFirst);
  expect(loadProject(second.id)).toEqual(updatedSecond);
});

test('loading saved projects through the reducer replaces sources, pieces, and history', () => {
  const { project: first } = createProject(preset('jeans-scrap'));
  const { project: second } = createProject(preset('jeans-second'));
  let state = initHistory(first);
  state = rootReducer(state, { type: 'SELECT_MODE', mode: { kind: 'freestyle' } });
  state = rootReducer(state, { type: 'SELECT_MODE', mode: { kind: 'pattern', patternId: 'tote' } });
  state = rootReducer(state, { type: 'UNDO' });
  expect(state.past).toHaveLength(1);
  expect(state.future).toHaveLength(1);
  saveProject(state.present);

  state = rootReducer(state, { type: 'LOAD_PROJECT', project: loadProject(second.id)! });
  expect(state).toEqual({ past: [], present: second, future: [] });
  state = rootReducer(state, { type: 'LOAD_PROJECT', project: loadProject(first.id)! });
  expect(state.present).toEqual({ ...first, mode: { kind: 'freestyle' } });
});

test('deleting a project leaves the other project intact', () => {
  const { project: first } = createProject(preset('jeans'));
  const { project: second, metadata } = createProject(preset('jeans-second'));
  saveProject(first);
  deleteProject(first.id);
  expect(listProjects()).toEqual([metadata]);
  expect(loadProject(first.id)).toBeNull();
  expect(loadProject(second.id)).toEqual(second);
  expect([...mockFiles.keys()].some((path) => path.includes(first.id))).toBe(false);
});

test('rename trims the name and preserves creation date and payload', () => {
  const { project, metadata } = createProject();
  const renamed = updateProjectMetadata(project.id, { name: '  Weekend Tote  ' });
  expect(renamed).toMatchObject({ name: 'Weekend Tote', createdAt: metadata.createdAt });
  expect(listProjects()).toEqual([renamed]);
  expect(loadProject(project.id)).toEqual(project);
});

test('completion persists the latest design and reopening restores Draft status', () => {
  const { project } = createProject(preset('skirt-a'));
  const edited = { ...project, pieces: project.pieces.slice(1) };
  jest.useFakeTimers();
  try {
    jest.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    saveProject(edited, { status: 'completed' });
    expect(listProjects()[0]).toMatchObject({
      status: 'completed',
      updatedAt: '2030-01-01T00:00:00.000Z',
    });
    expect(loadProject(project.id)).toEqual(edited);
    updateProjectMetadata(project.id, { status: 'draft' });
    expect(listProjects()[0]).toMatchObject({ status: 'draft' });
    expect(loadProject(project.id)).toEqual(edited);
  } finally {
    jest.useRealTimers();
  }
});

test('legacy migration preserves the ID and data and removes the old file after commit', () => {
  const legacy = preset('skirt-a');
  mockFiles.set(legacyPath, JSON.stringify(legacy));
  const metadata = listProjects();
  expect(metadata).toHaveLength(1);
  expect(metadata[0]).toMatchObject({ id: legacy.id, status: 'draft' });
  expect(loadProject(legacy.id)).toEqual(legacy);
  expect(mockFiles.has(legacyPath)).toBe(false);
  expect(listProjects()).toEqual(metadata);
});

test('a failed index commit leaves the legacy save available for retry', () => {
  const legacy = preset('jeans');
  const original = JSON.stringify(legacy);
  mockFiles.set(legacyPath, original);
  mockFailMoveTo = indexPath;
  expect(listProjects).toThrow('Simulated move failure');
  expect(mockFiles.get(legacyPath)).toBe(original);
  mockFailMoveTo = undefined;
  expect(listProjects()).toHaveLength(1);
  expect(loadProject(legacy.id)).toEqual(legacy);
});

test('an interrupted payload replacement can still read the previous save', () => {
  const { project } = createProject(preset('jeans'));
  mockFailMoveTo = `documents/projects/project-${project.id}.json`;
  expect(() => saveProject({ ...project, pieces: [] })).toThrow('Simulated move failure');
  expect(loadProject(project.id)).toEqual(project);
});

test('an unsupported legacy schema is left in place', () => {
  mockFiles.set(
    legacyPath,
    JSON.stringify({ ...preset('jeans'), schemaVersion: SCHEMA_VERSION + 1 }),
  );
  expect(listProjects).toThrow('Unsupported or invalid project file');
  expect(mockFiles.has(legacyPath)).toBe(true);
  expect(mockFiles.has(indexPath)).toBe(false);
});
