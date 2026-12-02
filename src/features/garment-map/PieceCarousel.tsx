/**
 * Owner: P1. The Garment map's piece browser: one cut-out card per recovered
 * piece, swiped left and right. Each card shows the piece's real outline (drawn
 * like the Studio tray cards) and its width, length, area and edge length.
 * Display only: every number is read or derived from the piece as it is.
 */
import { useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Svg, { Defs, Line, Pattern, Polygon as SvgPolygon, Rect } from 'react-native-svg';

import { AppText } from '@/components/AppText';
import { HardShadow, TapeLabel } from '@/components/zine/Decor';
import { DenimDefs } from '@/features/studio/denim';
import { bounds } from '@/features/studio/PieceCard';
import type { FabricPiece, PieceCategory } from '@/model/types';
import type { Polygon } from '@/model/units';
import { colors, fonts, lines, spacing, tiltAt } from '@/theme';

const MAX_CARD_W = 300;
const GAP = spacing.md;
const THUMB_H = 150;
/** Past this many pieces the dots get too small to read, so show "3 / 24" instead. */
const MAX_DOTS = 12;

type Filter = 'all' | PieceCategory;

interface PieceCarouselProps {
  pieces: FabricPiece[];
  /** Source names by id, shown on each card when the project has more than one source. */
  sourceNames?: Map<string, string>;
}

/** Total length of the outline's edges, in cm. */
function perimeter(polygon: Polygon): number {
  return polygon.reduce((sum, p, i) => {
    const next = polygon[(i + 1) % polygon.length] ?? p;
    return sum + Math.hypot(next.x - p.x, next.y - p.y);
  }, 0);
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString('en-US');
const categoryLabel = (category: string) => category.replace(/-/g, ' ');

export function PieceCarousel({ pieces, sourceNames }: PieceCarouselProps) {
  const { width: screenW } = useWindowDimensions();
  const cardW = Math.min(screenW - spacing.xl * 2 - GAP, MAX_CARD_W);
  const step = cardW + GAP;
  const sidePad = (screenW - step) / 2;

  const [filter, setFilter] = useState<Filter>('all');
  const [index, setIndex] = useState(0);
  const listRef = useRef<FlatList<FabricPiece>>(null);

  const categories = useMemo(() => {
    const counts = new Map<PieceCategory, number>();
    for (const piece of pieces) counts.set(piece.category, (counts.get(piece.category) ?? 0) + 1);
    return [...counts];
  }, [pieces]);

  const shown = filter === 'all' ? pieces : pieces.filter((p) => p.category === filter);
  const current = Math.min(index, Math.max(shown.length - 1, 0));

  function goTo(i: number) {
    const target = Math.max(0, Math.min(shown.length - 1, i));
    listRef.current?.scrollToOffset({ offset: target * step, animated: true });
    setIndex(target);
  }

  function pickFilter(next: Filter) {
    setFilter(next);
    setIndex(0);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const i = Math.round(e.nativeEvent.contentOffset.x / step);
    if (i !== index) setIndex(i);
  }

  const chips: [Filter, string, number][] = [
    ['all', 'All', pieces.length],
    ...categories.map(([c, n]): [Filter, string, number] => [c, categoryLabel(c), n]),
  ];

  return (
    <View style={styles.wrap}>
      {categories.length > 1 ? (
        // One swipeable row: a pair of jeans alone has 7 categories, too many to wrap.
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={[styles.bleed, { width: screenW }]}
          contentContainerStyle={styles.chips}
        >
          {chips.map(([key, label, count]) => {
            const on = key === filter;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Show ${label}, ${count} ${count === 1 ? 'piece' : 'pieces'}`}
                onPress={() => pickFilter(key)}
                style={[styles.chip, on && styles.chipOn]}
              >
                <AppText variant="caption" style={styles.chipText}>
                  {`${label} ${count}`}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      <FlatList
        ref={listRef}
        // Bleed past the Screen's side padding so neighbouring cards peek in from the edges.
        style={[styles.bleed, { width: screenW }]}
        contentContainerStyle={[styles.track, { paddingHorizontal: sidePad }]}
        data={shown}
        keyExtractor={(piece) => piece.id}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        onScroll={onScroll}
        scrollEventThrottle={16}
        getItemLayout={(_, i) => ({ length: step, offset: step * i, index: i })}
        renderItem={({ item, index: i }) => (
          <View style={{ width: step, paddingHorizontal: GAP / 2 }}>
            <PieceSlide
              piece={item}
              position={i}
              total={shown.length}
              width={cardW}
              active={i === current}
              sourceName={sourceNames?.get(item.sourceId)}
            />
          </View>
        )}
      />

      <View style={styles.nav}>
        <NavButton label="←" hint="Previous piece" onPress={() => goTo(current - 1)} />
        {shown.length <= MAX_DOTS ? (
          <View
            style={styles.dots}
            accessible
            accessibilityLabel={`Piece ${current + 1} of ${shown.length}`}
          >
            {shown.map((piece, i) => (
              <View key={piece.id} style={[styles.dot, i === current && styles.dotOn]} />
            ))}
          </View>
        ) : (
          <AppText variant="label">{`${current + 1} / ${shown.length}`}</AppText>
        )}
        <NavButton label="→" hint="Next piece" onPress={() => goTo(current + 1)} />
      </View>
    </View>
  );
}

function NavButton({ label, hint, onPress }: { label: string; hint: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.arrow, pressed && styles.arrowPressed]}
    >
      <AppText variant="bodyStrong">{label}</AppText>
    </Pressable>
  );
}

interface PieceSlideProps {
  piece: FabricPiece;
  position: number;
  total: number;
  width: number;
  active: boolean;
  sourceName?: string;
}

function PieceSlide({ piece, position, total, width, active, sourceName }: PieceSlideProps) {
  const b = bounds(piece.polygon);
  const edge = perimeter(piece.polygon);
  const area = Math.round(piece.areaCm2).toLocaleString('en-US');
  const summary =
    `${piece.displayName}. ${fmt(b.width)} by ${fmt(b.height)} centimeters, ` +
    `${area} square centimeters, ${fmt(edge)} centimeters of edge.`;

  return (
    <HardShadow
      color={colors.ink}
      style={{
        ...styles.slideShadow,
        opacity: active ? 1 : 0.55,
        transform: [{ rotate: `${tiltAt(position) * 0.6}deg` }],
      }}
    >
      <View style={[styles.card, { width }]} accessible accessibilityLabel={summary}>
        <View style={styles.cardHead}>
          <TapeLabel tone="highlight">
            {`${String(position + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`}
          </TapeLabel>
          <AppText
            variant="caption"
            color={colors.inkMuted}
            numberOfLines={1}
            style={styles.category}
          >
            {categoryLabel(piece.category)}
          </AppText>
        </View>
        <AppText variant="bodyStrong" numberOfLines={2}>
          {piece.displayName}
        </AppText>
        {sourceName ? (
          <AppText variant="caption" color={colors.inkMuted} numberOfLines={1}>
            {`from ${sourceName}`}
          </AppText>
        ) : null}

        <Outline piece={piece} width={width - spacing.md * 2 - lines.thin * 2} />

        <View style={styles.stats}>
          <Stat value={fmt(b.width)} unit="cm" label="width" />
          <Stat value={fmt(b.height)} unit="cm" label="length" />
          <Stat value={area} unit="cm²" label="surface area" highlight />
          <Stat value={fmt(edge)} unit="cm" label="edge length" />
        </View>
      </View>
    </HardShadow>
  );
}

/** The piece's outline in its colour with the halftone, on a scrap of graph paper. */
function Outline({ piece, width }: { piece: FabricPiece; width: number }) {
  const b = bounds(piece.polygon);
  const size = Math.max(b.width, b.height);
  const pad = size * 0.06;
  const viewBox = `${b.minX - pad} ${b.minY - pad} ${b.width + pad * 2} ${b.height + pad * 2}`;
  const outline = piece.polygon.map((p) => `${p.x},${p.y}`).join(' ');
  const patternId = `carousel-twill-${piece.id}`;

  return (
    <View style={[styles.thumb, { width }]}>
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <Pattern id="carousel-grid" patternUnits="userSpaceOnUse" width={14} height={14}>
            <Line x1={0} y1={0} x2={14} y2={0} stroke={colors.gridLine} strokeWidth={1} />
            <Line x1={0} y1={0} x2={0} y2={14} stroke={colors.gridLine} strokeWidth={1} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#carousel-grid)" />
      </Svg>
      <Svg width={width - spacing.md} height={THUMB_H - spacing.md} viewBox={viewBox}>
        <DenimDefs id={patternId} spacing={size / 18} />
        <SvgPolygon
          points={outline}
          fill={piece.color}
          stroke={colors.ink}
          strokeWidth={size / 90}
          strokeLinejoin="round"
        />
        <SvgPolygon points={outline} fill={`url(#${patternId})`} />
      </Svg>
    </View>
  );
}

function Stat({
  value,
  unit,
  label,
  highlight,
}: {
  value: string;
  unit: string;
  label: string;
  highlight?: boolean;
}) {
  return (
    <View style={[styles.stat, highlight && styles.statHighlight]}>
      <View style={styles.statValue}>
        <AppText variant="heading" numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </AppText>
        {/* Bowlby One has no ² glyph, so units are set in the typewriter font. */}
        <AppText variant="caption" style={styles.statUnit}>
          {unit}
        </AppText>
      </View>
      <AppText variant="caption" color={colors.inkMuted}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  chips: { flexDirection: 'row', gap: spacing.xs + 2, paddingHorizontal: spacing.md },
  chip: {
    borderWidth: lines.thin,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  chipOn: { backgroundColor: colors.pink },
  chipText: { fontFamily: fonts.typeBold, fontSize: 12, lineHeight: 16 },
  bleed: { marginHorizontal: -spacing.md, flexGrow: 0 },
  // Room above for the tilt and below for the hard shadow.
  track: { paddingTop: spacing.sm, paddingBottom: spacing.md },
  slideShadow: { alignSelf: 'flex-start' },
  card: {
    backgroundColor: colors.surface,
    borderWidth: lines.bold,
    borderColor: colors.ink,
    padding: spacing.md - 2,
    gap: spacing.xs,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  category: { flexShrink: 1 },
  thumb: {
    height: THUMB_H,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: lines.thin,
    borderStyle: 'dashed',
    borderColor: colors.ink,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    marginVertical: spacing.xs,
  },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
  stat: {
    flexBasis: '47%',
    flexGrow: 1,
    borderWidth: lines.bold,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  statHighlight: { backgroundColor: colors.highlight },
  statValue: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  statUnit: { fontFamily: fonts.typeBold },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  arrow: {
    width: 40,
    height: 40,
    borderWidth: lines.bold,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowPressed: { backgroundColor: colors.highlight },
  dots: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 7, maxWidth: 200 },
  dot: {
    width: 9,
    height: 9,
    borderWidth: lines.thin,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
    transform: [{ rotate: '45deg' }],
  },
  dotOn: { backgroundColor: colors.pink },
});
