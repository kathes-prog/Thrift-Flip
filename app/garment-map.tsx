/**
 * Owner: P1. Recovered panels, pockets and other pieces with counts,
 * dimensions and areas. Add garment / Add scrap are reachable from here.
 * Zine look: a big total, each source's header, then a swipeable carousel of
 * piece cards (outline + measurements) instead of a long list of numbers.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TapeLabel } from '@/components/zine/Decor';
import { PieceCarousel } from '@/features/garment-map/PieceCarousel';
import { MeasurementReview } from '@/intake/MeasurementReview';
import { formatArea } from '@/model/units';
import { useProject } from '@/state/ProjectContext';
import { canEditGarmentMeasurements } from '@/state/handlers/sources';
import { colors, spacing, text } from '@/theme';

const EDIT_UNAVAILABLE = 'Measurement editing is unavailable after design edits begin.';

export default function GarmentMap() {
  const { project, dispatch } = useProject();
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const totalCm2 = project.pieces.reduce((sum, p) => sum + p.areaCm2, 0);
  const garmentLimitReached = project.sources.some(
    (source) => source.type === 'additional-garment',
  );
  const sourceNames =
    project.sources.length > 1
      ? new Map(project.sources.map((source) => [source.id, source.displayName]))
      : undefined;

  if (editingSourceId !== null) {
    const source = project.sources.find(({ id }) => id === editingSourceId);
    return (
      <Screen key="measurements" title="Edit measurements" highlight="measurements">
        {source?.measurements && canEditGarmentMeasurements(source, project.pieces) ? (
          <MeasurementReview
            initialMeasurements={source.measurements}
            confirmLabel="Save measurements"
            onConfirm={(measurements) => {
              dispatch({ type: 'UPDATE_GARMENT_MEASUREMENTS', sourceId: source.id, measurements });
              setEditingSourceId(null);
            }}
          />
        ) : (
          <AppText color={colors.inkMuted}>{EDIT_UNAVAILABLE}</AppText>
        )}
        <Button
          label="Back to Garment Map"
          variant="secondary"
          onPress={() => setEditingSourceId(null)}
        />
      </Screen>
    );
  }

  return (
    <Screen
      key="map"
      kicker="Step 2/4 · your jeans"
      title="Garment map"
      highlight="garment"
      footer={
        <>
          {project.mode ? (
            <Button label="Resume Studio" onPress={() => router.push('/studio')} />
          ) : null}
          <Button
            label={project.mode ? 'Design options' : 'Start designing →'}
            variant={project.mode ? 'secondary' : 'primary'}
            onPress={() => router.push('/start')}
          />
        </>
      }
    >
      {project.sources.length === 0 ? (
        <AppText color={colors.inkMuted}>
          No garments yet. Load a preset from Dev fixtures to see sample data.
        </AppText>
      ) : (
        <View style={styles.total}>
          {/* Bowlby One has no ² glyph, so the unit is set in the typewriter font. */}
          <AppText style={text.display}>{formatArea(totalCm2).replace(/\s*cm²$/, '')}</AppText>
          <AppText variant="bodyStrong">cm² of recovered fabric</AppText>
          <TapeLabel tone="pink" style={styles.count}>
            {`${project.pieces.length} PIECES ↓`}
          </TapeLabel>
        </View>
      )}

      {project.sources.map((source) => {
        const pieces = project.pieces.filter((piece) => piece.sourceId === source.id);
        const hasMeasurements = source.type === 'original-garment' && !!source.measurements;
        const canEdit = hasMeasurements && canEditGarmentMeasurements(source, pieces);
        return (
          <View key={source.id} style={styles.source}>
            <View style={styles.sourceHead}>
              <View style={[styles.swatch, { backgroundColor: source.shade }]} />
              <AppText variant="heading" style={styles.sourceName}>
                {source.displayName.toUpperCase()}
              </AppText>
              {source.isSampleAnalysis ? <TapeLabel>SAMPLE ANALYSIS</TapeLabel> : null}
            </View>
            <AppText variant="caption" color={colors.inkMuted}>
              {pieces.length} {pieces.length === 1 ? 'piece' : 'pieces'} ·{' '}
              {formatArea(pieces.reduce((area, piece) => area + piece.areaCm2, 0))}
            </AppText>
            {hasMeasurements ? (
              <>
                <Button
                  label="Edit measurements"
                  variant="secondary"
                  disabled={!canEdit}
                  onPress={() => setEditingSourceId(source.id)}
                />
                {!canEdit ? (
                  <AppText variant="caption" color={colors.inkMuted}>
                    {EDIT_UNAVAILABLE}
                  </AppText>
                ) : null}
              </>
            ) : null}
          </View>
        );
      })}

      {project.pieces.length > 0 ? (
        <PieceCarousel pieces={project.pieces} sourceNames={sourceNames} />
      ) : null}

      <View style={styles.addRow}>
        <View style={styles.add}>
          <Button
            label="+ Garment"
            variant="secondary"
            disabled={garmentLimitReached}
            onPress={() => router.push({ pathname: '/new-garment', params: { from: 'materials' } })}
          />
        </View>
        <View style={styles.add}>
          <Button
            label="+ Scrap"
            variant="secondary"
            onPress={() => router.push({ pathname: '/patterns', params: { add: 'scrap' } })}
          />
        </View>
      </View>
      {garmentLimitReached ? (
        <AppText variant="caption" color={colors.inkMuted}>
          This project already has two garments.
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  total: { gap: 2, transform: [{ rotate: '-1.5deg' }] },
  count: { marginTop: spacing.sm },
  source: { gap: spacing.sm },
  sourceHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  sourceName: { flexShrink: 1 },
  swatch: { width: 18, height: 18 },
  addRow: { flexDirection: 'row', gap: spacing.sm },
  add: { flex: 1 },
});
