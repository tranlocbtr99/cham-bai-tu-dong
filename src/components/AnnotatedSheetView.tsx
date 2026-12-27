import React, { useState } from 'react';
import { Image, LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { BubbleOverlayItem } from '@/types';
import { COLORS, RADIUS } from '@/constants/theme';

interface Props {
  imageUri?: string;
  imageWidth?: number;
  imageHeight?: number;
  overlays: BubbleOverlayItem[];
  showOverlays?: boolean;
}

export function AnnotatedSheetView({
  imageUri,
  imageWidth = 768,
  imageHeight = 1024,
  overlays,
  showOverlays = true,
}: Props) {
  const [boxWidth, setBoxWidth] = useState(320);
  const aspect = imageHeight > 0 ? imageWidth / imageHeight : 0.75;
  const boxHeight = boxWidth / aspect;

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) setBoxWidth(w);
  };

  if (!imageUri) return null;

  return (
    <View style={[styles.wrap, { height: boxHeight }]} onLayout={onLayout}>
      <Image source={{ uri: imageUri }} style={styles.image} resizeMode="contain" />
      {showOverlays && overlays.length > 0 && (
        <Svg style={StyleSheet.absoluteFill} width={boxWidth} height={boxHeight}>
          {overlays.map((o, idx) => {
            const cx = o.x * boxWidth;
            const cy = o.y * boxHeight;
            const r = Math.max(4, o.r * boxWidth * 1.15);

            let stroke = COLORS.success;
            let fill = 'rgba(16, 185, 129, 0.25)';
            if (o.status === 'wrong') {
              stroke = COLORS.danger;
              fill = 'rgba(239, 68, 68, 0.28)';
            } else if (o.status === 'expected') {
              stroke = COLORS.primary;
              fill = 'rgba(37, 99, 235, 0.16)';
            } else if (o.status === 'sbd') {
              stroke = '#0EA5E9';
              fill = 'rgba(14, 165, 233, 0.22)';
            }

            return (
              <Circle
                key={idx}
                cx={cx}
                cy={cy}
                r={r}
                stroke={stroke}
                strokeWidth={2}
                fill={fill}
              />
            );
          })}
        </Svg>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
