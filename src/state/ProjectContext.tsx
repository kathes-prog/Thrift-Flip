import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { emptyProject } from '@/fixtures/presets';
import type { Project } from '@/model/types';
import * as store from '@/storage/projectStore';

import type { AppAction } from './actions';
import { initHistory, rootReducer, type HistoryState } from './reducer';

type Metadata = store.ProjectMetadata;
type MetadataChanges = Partial<Pick<Metadata, 'name' | 'status'>>;

interface ProjectContextValue {
  project: Project;
  activeMetadata: Metadata | null;
  dispatch: (action: AppAction) => void;
  canUndo: boolean;
  undo: () => void;
  canRedo: boolean;
  redo: () => void;
  startProject: () => Project;
  openProject: (id: string) => Project;
  flushProject: () => void;
  saveActiveProject: (changes?: MetadataChanges) => void;
  changeProjectMetadata: (id: string, changes: MetadataChanges) => void;
  removeProject: (id: string) => void;
}

interface Session {
  history: HistoryState;
  metadata: Metadata | null;
  saved: Project | null;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);
const AUTOSAVE_DELAY_MS = 500;

export function ProjectProvider({
  children,
  initialProject,
}: {
  children: ReactNode;
  initialProject?: Project;
}) {
  const [session, setSession] = useState<Session>(() => ({
    history: initHistory(initialProject ?? emptyProject()),
    metadata: null,
    saved: null,
  }));
  // Navigation and save handlers need committed edits even before React re-renders.
  const current = useRef(session);

  const update = useCallback((next: Session) => {
    current.current = next;
    setSession(next);
  }, []);

  function dispatch(action: AppAction) {
    const latest = current.current;
    // Loading a dev preset into a saved project keeps its identity.
    const nextAction =
      action.type === 'LOAD_PROJECT' && latest.metadata
        ? { ...action, project: { ...action.project, id: latest.metadata.id } }
        : action;
    const history = rootReducer(latest.history, nextAction);
    if (history !== latest.history) update({ ...latest, history });
  }

  const flushProject = useCallback(() => {
    const latest = current.current;
    const project = latest.history.present;
    if (!latest.metadata || latest.saved === project) return;
    const metadata = store.saveProject(project);
    update({ ...latest, metadata, saved: project });
  }, [update]);

  const autosave = useCallback(() => {
    try {
      flushProject();
    } catch (error) {
      console.error('Project autosave failed', error);
    }
  }, [flushProject]);

  useEffect(() => {
    if (!session.metadata || session.saved === session.history.present) return;
    const timeout = setTimeout(autosave, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timeout);
  }, [autosave, session]);

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') autosave();
    });
    return () => listener.remove();
  }, [autosave]);

  function activate(project: Project, metadata: Metadata) {
    const history = rootReducer(current.current.history, { type: 'LOAD_PROJECT', project });
    update({ history, metadata, saved: project });
    return project;
  }

  function startProject() {
    flushProject();
    const { project, metadata } = store.createProject();
    return activate(project, metadata);
  }

  function openProject(id: string) {
    flushProject();
    const project = store.loadProject(id);
    const metadata = store.listProjects().find((entry) => entry.id === id);
    if (!project || !metadata) throw new Error('Project could not be opened.');
    return activate(project, metadata);
  }

  function saveActiveProject(changes?: MetadataChanges) {
    const latest = current.current;
    const project = latest.history.present;
    if (!latest.metadata) {
      const created = store.createProject(project);
      // Keep the editor's undo and redo data when first saving a dev session.
      const { history } = latest;
      const withId = (entry: Project) => ({ ...entry, id: created.project.id });
      update({
        history: {
          past: history.past.map(withId),
          present: created.project,
          future: history.future.map(withId),
        },
        metadata: created.metadata,
        saved: created.project,
      });
      if (changes) saveActiveProject(changes);
      return;
    }
    const metadata = store.saveProject(project, changes);
    update({ ...latest, metadata, saved: project });
  }

  function changeProjectMetadata(id: string, changes: MetadataChanges) {
    if (current.current.metadata?.id === id) {
      saveActiveProject(changes);
    } else {
      store.updateProjectMetadata(id, changes);
    }
  }

  function removeProject(id: string) {
    store.deleteProject(id);
    if (current.current.metadata?.id === id) {
      update({ history: initHistory(emptyProject()), metadata: null, saved: null });
    }
  }

  return (
    <ProjectContext.Provider
      value={{
        project: session.history.present,
        activeMetadata: session.metadata,
        dispatch,
        canUndo: session.history.past.length > 0,
        undo: () => dispatch({ type: 'UNDO' }),
        canRedo: session.history.future.length > 0,
        redo: () => dispatch({ type: 'REDO' }),
        startProject,
        openProject,
        flushProject,
        saveActiveProject,
        changeProjectMetadata,
        removeProject,
      }}
    >
      {children}
    </ProjectContext.Provider>
  );
}

export function useProject(): ProjectContextValue {
  const context = useContext(ProjectContext);
  if (!context) throw new Error('useProject must be used inside <ProjectProvider>');
  return context;
}
