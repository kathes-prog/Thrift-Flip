import { router } from 'expo-router';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { useZineAlert } from '@/components/zine/ZineAlert';
import { CuttingPlanSummary } from '@/features/cutting-plan/CuttingPlanSummary';
import { useProject } from '@/state/ProjectContext';

export default function CuttingPlan() {
  const { project, activeMetadata, saveActiveProject, flushProject } = useProject();
  const alert = useZineAlert();
  const completed = activeMetadata?.status === 'completed';

  function run(action: () => void) {
    try {
      action();
    } catch (error) {
      alert('Project could not be saved', String(error));
    }
  }

  return (
    <Screen
      kicker="Step 4/4"
      title="Cutting plan"
      highlight="plan"
      footer={
        <>
          <Button
            label={completed ? 'Reopen project' : 'Mark project complete'}
            onPress={() =>
              run(() => {
                saveActiveProject({ status: completed ? 'draft' : 'completed' });
                router.dismissTo('/');
              })
            }
          />
          <Button
            label="Back to Projects"
            variant="secondary"
            onPress={() =>
              run(() => {
                flushProject();
                router.dismissTo('/');
              })
            }
          />
        </>
      }
    >
      <CuttingPlanSummary project={project} />
      <Button
        label="Save on this device"
        icon="save"
        variant="secondary"
        onPress={() =>
          run(() => {
            saveActiveProject();
            alert('Saved', 'Your project is saved on this device.');
          })
        }
      />
    </Screen>
  );
}
