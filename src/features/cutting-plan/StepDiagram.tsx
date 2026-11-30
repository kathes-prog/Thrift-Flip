import { StyleSheet, View } from 'react-native';
import Svg, { Line, Polygon, Text as SvgText } from 'react-native-svg';

import type { Diagram } from './diagram';

/** Tallest a diagram is drawn, in points. Wide diagrams use the full width. */
const MAX_HEIGHT = 300;

/** Draws one step's picture. All sizes come from the diagram's own unit, so it scales cleanly. */
export function StepDiagram({ diagram }: { diagram: Diagram }) {
  const { viewBox: v, unit: u } = diagram;
  const aspect = Math.min(2.4, Math.max(0.5, v.w / v.h));

  return (
    <View
      style={[styles.frame, { maxWidth: Math.round(MAX_HEIGHT * aspect), aspectRatio: aspect }]}
    >
      <Svg width="100%" height="100%" viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`}>
        {diagram.lines
          .filter((l) => l.under)
          .map((l, i) => (
            <Line
              key={`u${i}`}
              x1={l.from.x}
              y1={l.from.y}
              x2={l.to.x}
              y2={l.to.y}
              stroke={l.color}
              strokeWidth={(l.width ?? 0.8) * u}
            />
          ))}
        {diagram.shapes.map((s, i) => (
          <Polygon
            key={`s${i}`}
            points={s.points.map((p) => `${p.x},${p.y}`).join(' ')}
            fill={s.fill}
            fillOpacity={s.opacity ?? 1}
            stroke={s.stroke ?? 'none'}
            strokeWidth={0.5 * u}
          />
        ))}
        {diagram.lines
          .filter((l) => !l.under)
          .map((l, i) => (
            <Line
              key={`l${i}`}
              x1={l.from.x}
              y1={l.from.y}
              x2={l.to.x}
              y2={l.to.y}
              stroke={l.color}
              strokeWidth={(l.width ?? 0.8) * u}
              strokeDasharray={l.dashed ? `${3 * u},${2 * u}` : undefined}
              strokeLinecap="butt"
            />
          ))}
        {diagram.labels.map((t, i) => {
          const size = (t.size ?? 4.4) * u;
          return (
            <SvgText
              key={`t${i}`}
              x={t.at.x}
              y={t.at.y + size * 0.35}
              fontSize={size}
              fill={t.color ?? '#2B2B2B'}
              textAnchor={t.anchor ?? 'middle'}
              fontWeight={t.bold ? 'bold' : 'normal'}
            >
              {t.text}
            </SvgText>
          );
        })}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignSelf: 'center',
    width: '100%',
    marginTop: 8,
    backgroundColor: '#FBFAF6',
    borderWidth: 1,
    borderColor: '#2B2B2B',
  },
});
