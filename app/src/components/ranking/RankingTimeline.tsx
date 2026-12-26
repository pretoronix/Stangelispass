import React, { useMemo } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
import { format } from "date-fns";
import { useBeersQuery } from "@/hooks/query";
import { borderRadius, colors, spacing, typography } from "@/lib/theme";
import {
  MAX_LINES,
  TIMELINE_LINE_COLORS,
  axisTimeFormat,
  buildTimeline,
  computeLead,
  spreadLabels,
  type TimelinePoint,
  type TimelineSlots,
} from "@/utils/rankingCharts";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";
import type { UserBeerCount } from "@/utils/home/homeEventData";
import { RankingLeadHistory } from "./RankingLeadHistory";
import { RankingChartHint } from "./RankingChartHint";

const HEIGHT = 240;
const PLOT = { top: 12, right: 104, bottom: 28, left: 28 };
const LABEL_GAP = 16;
const MAX_NAME_LENGTH = 9;

const shortName = (name: string) => {
  const chars = Array.from(name);
  return chars.length > MAX_NAME_LENGTH
    ? `${chars.slice(0, MAX_NAME_LENGTH - 1).join("")}…`
    : name;
};

interface RankingTimelineProps {
  eventId: string;
  counts: UserBeerCount[];
  slots: TimelineSlots;
  /** Drink of the round; beer when missing. */
  drinkMode?: string | null;
  onToggle: (userId: string) => void;
  hasCustomSelection?: boolean;
  onResetSelection?: () => void;
}

export function RankingTimeline({
  eventId,
  counts,
  slots,
  drinkMode,
  onToggle,
  hasCustomSelection = false,
  onResetSelection,
}: RankingTimelineProps) {
  const { width: windowWidth } = useWindowDimensions();
  const { data: beers, isLoading } = useBeersQuery(eventId);
  const timeline = useMemo(
    () => buildTimeline(beers || [], counts),
    [beers, counts],
  );
  const lead = useMemo(() => computeLead(beers || []), [beers]);
  const drink = getDrinkMode(drinkMode);

  if (!beers) {
    return (
      <RankingChartHint
        text={
          isLoading
            ? "Loading the timeline…"
            : "Couldn't load the timeline. Pull down to try again."
        }
      />
    );
  }

  if (!timeline) {
    return (
      <RankingChartHint
        text={`The timeline starts at three ${drinkWord(drink, 3)}.`}
      />
    );
  }

  const width = windowWidth - 4 * spacing.md;
  const plotRight = width - PLOT.right;
  const plotBottom = HEIGHT - PLOT.bottom;
  const { start, end } = timeline;

  const lines = counts.flatMap(({ userId, name }) => {
    const slot = slots.indexOf(userId);
    const points = timeline.series.get(userId);
    if (slot === -1 || !points) return [];
    const total = points.at(-1)?.total ?? 0;
    return [{ userId, name, points, total, color: TIMELINE_LINE_COLORS[slot] }];
  });
  const highest = Math.max(1, ...lines.map((line) => line.total));
  const tickStep = Math.ceil(highest / 4);
  const ticks = Array.from(
    { length: Math.ceil(highest / tickStep) + 1 },
    (_, i) => i * tickStep,
  );
  const top = tickStep * (ticks.length - 1);

  const x = (time: number) =>
    PLOT.left + ((time - start) / (end - start)) * (plotRight - PLOT.left);
  const y = (total: number) =>
    plotBottom - (total / top) * (plotBottom - PLOT.top);
  // Horizontal to the next beer, then up; the last total runs to the right edge.
  const stepPath = (points: TimelinePoint[]) =>
    points
      .map((p, i) =>
        i === 0 ? `M${x(p.time)} ${y(p.total)}` : `H${x(p.time)}V${y(p.total)}`,
      )
      .join("") + `H${plotRight}`;

  // Mark exact overtakes (phase index >= 1) on visible lines.
  const leadMarkers =
    lead && lead.changes > 0
      ? lead.phases.slice(1).flatMap((phase) => {
          const line = lines.find((l) => l.userId === phase.userId);
          if (!line) return [];
          const match = [...line.points]
            .reverse()
            .find((p) => p.time <= phase.start);
          if (!match) return [];
          return [
            {
              key: `${phase.userId}-${phase.start}`,
              cx: x(phase.start),
              cy: y(match.total),
              color: line.color,
            },
          ];
        })
      : [];

  const labelPositions = spreadLabels(
    lines.map((line) => y(line.total)),
    LABEL_GAP,
    PLOT.top,
    plotBottom,
  );
  const timeFormat = axisTimeFormat(start, end);
  const isFull = lines.length >= MAX_LINES;
  const title = `${drink.plural} over time`;

  return (
    <>
      <View style={styles.card} testID="ranking.timeline">
        <View style={styles.titleRow}>
          <Text style={styles.title}>{title}</Text>
          {hasCustomSelection && onResetSelection && (
            <Pressable
              testID="ranking.timeline.reset"
              onPress={onResetSelection}
              accessibilityRole="button"
              accessibilityLabel="Reset selected people"
              hitSlop={8}
            >
              <Text style={styles.resetText}>Reset</Text>
            </Pressable>
          )}
        </View>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={`${title}. ${lines
            .map((line) => `${line.name} ${line.total}`)
            .join(", ")}`}
        >
          <Svg width={width} height={HEIGHT}>
            {ticks.map((tick) => (
              <React.Fragment key={tick}>
                <Line
                  x1={PLOT.left}
                  x2={plotRight}
                  y1={y(tick)}
                  y2={y(tick)}
                  stroke={colors.surfaceLight}
                  strokeWidth={1}
                />
                <SvgText
                  x={PLOT.left - 8}
                  y={y(tick) + 4}
                  fill={colors.textMuted}
                  fontSize={12}
                  textAnchor="end"
                >
                  {tick}
                </SvgText>
              </React.Fragment>
            ))}
            <SvgText
              x={PLOT.left}
              y={HEIGHT - 8}
              fill={colors.textMuted}
              fontSize={12}
            >
              {format(start, timeFormat)}
            </SvgText>
            <SvgText
              x={plotRight}
              y={HEIGHT - 8}
              fill={colors.textMuted}
              fontSize={12}
              textAnchor="end"
            >
              {format(end, timeFormat)}
            </SvgText>
            {lines.map((line, i) => {
              const labelY = labelPositions[i] ?? y(line.total);
              return (
                <React.Fragment key={line.userId}>
                  <Path
                    testID={`ranking.timeline.line.${line.userId}`}
                    d={stepPath(line.points)}
                    stroke={line.color}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    fill="none"
                  />
                  <Circle
                    cx={plotRight + 10}
                    cy={labelY}
                    r={4}
                    fill={line.color}
                  />
                  <SvgText
                    x={plotRight + 18}
                    y={labelY + 4}
                    fill={colors.textPrimary}
                    fontSize={12}
                  >
                    {`${shortName(line.name)} ${line.total}`}
                  </SvgText>
                </React.Fragment>
              );
            })}
            {leadMarkers.map((marker) => (
              <Circle
                key={marker.key}
                cx={marker.cx}
                cy={marker.cy}
                r={4.5}
                fill={colors.surface}
                stroke={marker.color}
                strokeWidth={2}
              />
            ))}
          </Svg>
        </View>
        <View style={styles.chips}>
          {counts.map(({ userId, name }) => {
            const slot = slots.indexOf(userId);
            const selected = slot !== -1;
            const disabled = !selected && isFull;
            return (
              <Pressable
                key={userId}
                testID={`ranking.timeline.toggle.${userId}`}
                onPress={() => onToggle(userId)}
                disabled={disabled}
                accessibilityRole="checkbox"
                accessibilityLabel={name}
                accessibilityState={{ checked: selected, disabled }}
                style={[
                  styles.chip,
                  selected && { borderColor: TIMELINE_LINE_COLORS[slot] },
                  disabled && styles.chipDisabled,
                ]}
              >
                <Text style={styles.chipText} numberOfLines={1}>
                  {name}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {isFull && counts.length > MAX_LINES && (
          <Text style={styles.note}>
            Up to {MAX_LINES} people. Tap one to remove them.
          </Text>
        )}
      </View>
      <RankingLeadHistory beers={beers || []} counts={counts} slots={slots} />
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: {
    ...typography.headline,
  },
  resetText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: "600",
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  chip: {
    minHeight: 44,
    maxWidth: "100%",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.full,
    borderWidth: 2,
    borderColor: colors.surfaceLight,
  },
  chipDisabled: {
    opacity: 0.4,
  },
  chipText: {
    ...typography.caption,
    color: colors.textPrimary,
  },
  note: {
    ...typography.small,
  },
});
