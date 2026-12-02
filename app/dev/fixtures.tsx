/**
 * Shared: load a preset project so each owner can test independently.
 */
import { router } from 'expo-router';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { presets } from '@/fixtures/presets';
import { projectRoute } from '@/state/projectRoute';
import { useProject } from '@/state/ProjectContext';
import { colors } from '@/theme';

export default function DevFixtures() {
  const { project, dispatch, activeMetadata } = useProject();

  return (
    <Screen title="Dev fixtures">
      <AppText color={colors.inkMuted}>
        Current project: {project.sources.length} sources, {project.pieces.length} pieces. Loading a
        preset clears undo history.
      </AppText>
      {activeMetadata ? (
        <AppText color={colors.inkMuted}>
          Loading a preset replaces the contents of {activeMetadata.name}.
        </AppText>
      ) : null}
      {(['Shared', 'P1', 'P2', 'P3'] as const).map((owner) => (
        <Card key={owner}>
          <AppText variant="heading">{owner}</AppText>
          {presets
            .filter((p) => p.owner === owner)
            .map((preset) => (
              <Button
                key={preset.id}
                variant="secondary"
                label={preset.label}
                onPress={() => {
                  const loaded = preset.make();
                  dispatch({ type: 'LOAD_PROJECT', project: loaded });
                  router.replace(loaded.mode ? '/studio' : projectRoute(loaded));
                }}
              />
            ))}
        </Card>
      ))}
    </Screen>
  );
}
