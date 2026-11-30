import { AppText } from '@/components/AppText';
import { Card } from '@/components/Card';
import { formatArea } from '@/model/units';
import { selectFabricBankSources, selectTracker } from '@/state/selectors';
import { useProject } from '@/state/ProjectContext';
import { colors } from '@/theme';

export function FabricTracker() {
  const { project } = useProject();
  const { availableCm2 } = selectTracker(project);
  const sources = selectFabricBankSources(project);
  const pieceCount = sources.reduce((total, source) => total + source.availablePieces, 0);

  return (
    <Card>
      <AppText variant="heading">Fabric Bank</AppText>
      <AppText variant="bodyStrong">
        {formatArea(availableCm2)} available across {pieceCount}{' '}
        {pieceCount === 1 ? 'piece' : 'pieces'}
      </AppText>
      {sources.map(({ id, displayName, availablePieces, availableCm2: sourceArea }) => (
        <AppText key={id} color={colors.inkMuted}>
          {displayName} · {availablePieces} available {availablePieces === 1 ? 'piece' : 'pieces'} ·{' '}
          {formatArea(sourceArea)}
        </AppText>
      ))}
    </Card>
  );
}
