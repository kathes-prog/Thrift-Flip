import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { PaperBackground, TapeLabel } from '@/components/zine/Decor';
import { useZineAlert } from '@/components/zine/ZineAlert';
import { useProject } from '@/state/ProjectContext';
import { projectRoute } from '@/state/projectRoute';
import { listProjects, type ProjectMetadata } from '@/storage/projectStore';
import { colors, fonts, lines, spacing } from '@/theme';

/** Each cut-out letter: its paper, ink and tilt. */
const LETTERS: { ch: string; bg: string; fg: string; tilt: number; outline?: boolean }[][] = [
  [
    { ch: 'T', bg: colors.ink, fg: colors.inkInverse, tilt: -4 },
    { ch: 'H', bg: colors.highlight, fg: colors.ink, tilt: 3 },
    { ch: 'R', bg: colors.surface, fg: colors.ink, tilt: -2, outline: true },
    { ch: 'I', bg: colors.pink, fg: colors.ink, tilt: 5 },
    { ch: 'F', bg: colors.ink, fg: colors.inkInverse, tilt: -3 },
    { ch: 'T', bg: colors.surface, fg: colors.ink, tilt: 2, outline: true },
  ],
  [
    { ch: 'F', bg: colors.denimOriginal, fg: colors.inkInverse, tilt: 2 },
    { ch: 'L', bg: colors.highlight, fg: colors.ink, tilt: -5 },
    { ch: 'I', bg: colors.ink, fg: colors.inkInverse, tilt: 3 },
    { ch: 'P', bg: colors.pink, fg: colors.ink, tilt: -2 },
  ],
];

export default function Home() {
  const insets = useSafeAreaInsets();
  const alert = useZineAlert();
  const { startProject, openProject, flushProject, changeProjectMetadata, removeProject } =
    useProject();
  const [projects, setProjects] = useState<ProjectMetadata[]>([]);
  const [nameEdit, setNameEdit] = useState<{ id: string; name: string } | null>(null);
  const [readError, setReadError] = useState(false);

  const refresh = useCallback(() => {
    try {
      flushProject();
      setProjects(listProjects());
      setReadError(false);
    } catch (error) {
      setReadError(true);
      alert('Projects could not be refreshed', String(error));
    }
  }, [alert, flushProject]);

  useFocusEffect(refresh);

  function run(action: () => void) {
    try {
      action();
    } catch (error) {
      alert('Project action failed', String(error));
    }
  }

  function confirmDelete(project: ProjectMetadata) {
    Alert.alert('Delete project?', `“${project.name}” will be removed from this device.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          run(() => {
            removeProject(project.id);
            if (nameEdit?.id === project.id) setNameEdit(null);
            refresh();
          }),
      },
    ]);
  }

  return (
    <View style={styles.screen}>
      <PaperBackground />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg },
        ]}
      >
        <View accessible accessibilityRole="header" accessibilityLabel="Thrift Flip">
          {LETTERS.map((row, r) => (
            <View key={r} style={styles.letterRow}>
              {row.map((l, i) => (
                <View
                  key={i}
                  style={[
                    styles.letter,
                    r === 1 && styles.letterBig,
                    { backgroundColor: l.bg, transform: [{ rotate: `${l.tilt}deg` }] },
                    l.outline && styles.letterOutline,
                  ]}
                >
                  <Text
                    maxFontSizeMultiplier={1}
                    style={[styles.letterText, r === 1 && styles.letterTextBig, { color: l.fg }]}
                  >
                    {l.ch}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>

        <Button
          label="+ Start a new flip"
          onPress={() =>
            run(() => {
              startProject();
              router.push('/new-garment');
            })
          }
        />

        <AppText variant="heading" accessibilityRole="header">
          Projects
        </AppText>
        {readError ? (
          <Button label="Retry loading projects" onPress={refresh} variant="secondary" />
        ) : null}
        {!readError && projects.length === 0 ? (
          <AppText color={colors.inkMuted}>Your saved flips will appear here.</AppText>
        ) : null}
        {projects.map((project) => (
          <Card key={project.id}>
            <View style={styles.cardHeading}>
              <AppText variant="heading" style={styles.projectName}>
                {project.name}
              </AppText>
              <TapeLabel>{project.status === 'completed' ? 'Completed' : 'Draft'}</TapeLabel>
            </View>
            <AppText variant="caption" color={colors.inkMuted}>
              Updated {new Date(project.updatedAt).toLocaleDateString()}
            </AppText>
            <Button
              label="Open"
              variant="highlight"
              onPress={() => run(() => router.push(projectRoute(openProject(project.id))))}
            />
            {nameEdit?.id === project.id ? (
              <>
                <TextInput
                  accessibilityLabel="Project name"
                  autoFocus
                  maxLength={80}
                  value={nameEdit.name}
                  onChangeText={(name) => setNameEdit({ id: project.id, name })}
                  style={styles.nameInput}
                />
                <View style={styles.actions}>
                  <Button
                    label="Save name"
                    variant="secondary"
                    disabled={!nameEdit.name.trim()}
                    onPress={() =>
                      run(() => {
                        changeProjectMetadata(project.id, { name: nameEdit.name });
                        setNameEdit(null);
                        refresh();
                      })
                    }
                  />
                  <Button label="Cancel" variant="secondary" onPress={() => setNameEdit(null)} />
                </View>
              </>
            ) : (
              <View style={styles.actions}>
                <ProjectAction
                  label="Rename"
                  onPress={() => setNameEdit({ id: project.id, name: project.name })}
                />
                <ProjectAction
                  label={project.status === 'completed' ? 'Reopen' : 'Mark Completed'}
                  onPress={() =>
                    run(() => {
                      changeProjectMetadata(project.id, {
                        status: project.status === 'completed' ? 'draft' : 'completed',
                      });
                      refresh();
                    })
                  }
                />
                <ProjectAction label="Delete" onPress={() => confirmDelete(project)} />
              </View>
            )}
          </Card>
        ))}

        <View style={styles.devLinks}>
          <ProjectAction label="Hello Styles" onPress={() => router.push('/dev/styles')} />
          <ProjectAction label="Dev fixtures" onPress={() => router.push('/dev/fixtures')} />
        </View>
      </ScrollView>
    </View>
  );
}

function ProjectAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.action}>
      <AppText variant="label">{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, paddingHorizontal: spacing.md + 2, gap: spacing.md },
  letterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 6 },
  letter: { paddingHorizontal: 7, paddingVertical: 2, minWidth: 40, alignItems: 'center' },
  letterBig: { minWidth: 60 },
  letterOutline: { borderWidth: lines.bold, borderColor: colors.ink },
  letterText: { fontFamily: fonts.display, fontSize: 44, lineHeight: 54 },
  letterTextBig: { fontSize: 62, lineHeight: 74 },
  cardHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  projectName: { flexGrow: 1, flexShrink: 1 },
  nameInput: {
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    color: colors.ink,
    borderWidth: lines.bold,
    borderColor: colors.ink,
    fontFamily: fonts.typeBold,
    fontSize: 16,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md },
  action: { minHeight: 44, justifyContent: 'center' },
  devLinks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.lg },
});
