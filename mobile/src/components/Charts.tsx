import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { colors, fonts } from '../theme';
import { BreakdownItem } from '../types';

export function DonutChart({
  data,
  size = 148,
  strokeWidth = 20,
  centerTitle,
  centerSubtitle,
}: {
  data: BreakdownItem[];
  size?: number;
  strokeWidth?: number;
  centerTitle: string;
  centerSubtitle?: string;
}) {
  const r = (size - strokeWidth) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * r;
  const total = data.reduce((s, d) => s + d.amount, 0);

  let cumulative = 0;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size}>
        <G rotation="-90" origin={`${cx}, ${cy}`}>
          <Circle
            cx={cx}
            cy={cy}
            r={r}
            stroke={colors.borderLight}
            strokeWidth={strokeWidth}
            fill="transparent"
          />
          {total > 0 &&
            data.map((item) => {
              const frac = item.amount / total;
              const dash = Math.max(0, frac * circumference - 2);
              const offset = -(cumulative * circumference);
              cumulative += frac;
              return (
                <Circle
                  key={item.category}
                  cx={cx}
                  cy={cy}
                  r={r}
                  stroke={item.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={offset}
                  strokeLinecap="round"
                  fill="transparent"
                />
              );
            })}
        </G>
      </Svg>
      <View style={styles.donutCenter}>
        <Text style={styles.donutTitle} numberOfLines={1}>{centerTitle}</Text>
        {centerSubtitle ? (
          <Text style={styles.donutSub} numberOfLines={1}>{centerSubtitle}</Text>
        ) : null}
      </View>
    </View>
  );
}

export function ProgressRing({
  pct,
  size = 56,
  strokeWidth = 6,
  color = colors.mint,
  label,
}: {
  pct: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size}>
        <G rotation="-90" origin={`${size / 2}, ${size / 2}`}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.borderLight} strokeWidth={strokeWidth} fill="transparent" />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={`${c} ${c}`}
            strokeDashoffset={offset}
            strokeLinecap="round"
            fill="transparent"
          />
        </G>
      </Svg>
      <Text style={styles.ringLabel}>{label ?? `${Math.round(clamped)}%`}</Text>
    </View>
  );
}

export function ProgressBar({
  pct,
  color = colors.mint,
  trackColor = colors.borderLight,
  height = 9,
}: {
  pct: number;
  color?: string;
  trackColor?: string;
  height?: number;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <View style={[styles.barTrack, { height, backgroundColor: trackColor, borderRadius: height }]}>
      <View
        style={[
          styles.barFill,
          { width: `${clamped}%`, height, backgroundColor: color, borderRadius: height },
        ]}
      />
    </View>
  );
}

export function SegmentedBar({
  segments,
  height = 14,
}: {
  segments: { value: number; color: string; label?: string }[];
  height?: number;
}) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  return (
    <View style={[styles.segTrack, { height, borderRadius: height }]}>
      {total > 0 ? (
        segments.map((seg, i) => {
          const flex = Math.max(0, seg.value) / total;
          if (flex <= 0) return null;
          return (
            <View
              key={i}
              style={{
                flex,
                height,
                backgroundColor: seg.color,
                marginRight: i < segments.length - 1 ? 2 : 0,
              }}
            />
          );
        })
      ) : (
        <View style={{ flex: 1, backgroundColor: colors.borderLight }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  donutTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    color: colors.ink,
  },
  donutSub: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: colors.muted,
    marginTop: 1,
  },
  ringLabel: {
    position: 'absolute',
    fontFamily: fonts.extraBold,
    fontSize: 12,
    color: colors.ink,
  },
  barTrack: {
    width: '100%',
    overflow: 'hidden',
  },
  barFill: {},
  segTrack: {
    width: '100%',
    flexDirection: 'row',
    overflow: 'hidden',
    backgroundColor: colors.borderLight,
  },
});
