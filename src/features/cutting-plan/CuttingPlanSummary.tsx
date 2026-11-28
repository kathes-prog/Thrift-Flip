import { View, Text, StyleSheet } from 'react-native';
import type { Project } from '@/model/types';
import { colors, spacing } from '@/theme';
import { countOriginalPieces, generateInstructions } from './generateInstructions';

export function CuttingPlanSummary({ project }: { project: Project }) {
  const placed = project.pieces.filter((p) => p.status === 'canvas');
  const usedArea = placed.reduce((sum, p) => sum + p.areaCm2, 0);
  // Original fabric pieces used, not the pieces currently on the canvas
  const piecesUsed = countOriginalPieces(project);

  // Generate the dynamic steps!
  const instructions = generateInstructions(project);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Your Custom Make Plan</Text>

      <View style={styles.statRow}>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{piecesUsed}</Text>
          <Text style={styles.statLabel}>Pieces used</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{Math.round(usedArea).toLocaleString()}</Text>
          <Text style={styles.statLabel}>cm² used</Text>
        </View>
      </View>

      <View style={styles.planList}>
        {instructions.map((step, index) => (
          <View key={step.id} style={styles.step}>
            <Text style={styles.stepNum}>{String(index + 1).padStart(2, '0')}</Text>
            <View style={styles.stepContent}>
              <Text style={styles.stepTitle}>{step.title}</Text>
              <Text style={styles.stepDesc}>{step.description}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.md, backgroundColor: colors.surface, borderRadius: 16 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: spacing.md, color: colors.ink },
  statRow: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: spacing.lg },
  stat: { alignItems: 'center' },
  statValue: { fontSize: 24, fontWeight: '700', color: colors.ink },
  statLabel: { fontSize: 12, color: colors.inkMuted, marginTop: 4 },
  planList: { gap: spacing.md },
  step: { flexDirection: 'row', gap: spacing.md },
  stepNum: { fontSize: 14, fontWeight: '700', color: colors.inkMuted, marginTop: 2 },
  stepContent: { flex: 1 },
  stepTitle: { fontSize: 14, fontWeight: '600', color: colors.ink },
  stepDesc: { fontSize: 13, color: colors.inkMuted, marginTop: 2, lineHeight: 18 },
});
