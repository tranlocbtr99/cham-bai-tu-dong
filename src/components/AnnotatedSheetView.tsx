import React, { useEffect, useState } from 'react';
import { Image, ImageLoadEventData, NativeSyntheticEvent, StyleSheet, View } from 'react-native';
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

const VB_WIDTH = 1000;

export function AnnotatedSheetView({
  imageUri,
  imageWidth,
  imageHeight,
  overlays,
  showOverlays = true,
}: Props) {
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    setNaturalSize(null);
  }, [imageUri]);

  if (!imageUri) return null;

  const effectiveW =
    imageWidth && imageWidth > 0
      ? imageWidth
      : naturalSize && naturalSize.w > 0
        ? naturalSize.w
        : 768;
  const effectiveH =
    imageHeight && imageHeight > 0
      ? imageHeight
      : naturalSize && naturalSize.h > 0
        ? naturalSize.h
        : 1024;

  const rawAspect = effectiveW / effectiveH;
  const aspect = Math.min(2.5, Math.max(0.4, Number.isFinite(rawAspect) ? rawAspect : 0.75));
  const vbHeight = VB_WIDTH / aspect;

  const handleLoad = (e: NativeSyntheticEvent<ImageLoadEventData>) => {
    const src = e.nativeEvent?.source;
    if (src && src.width > 0 && src.height > 0) {
      setNaturalSize({ w: src.width, h: src.height });
    }
  };

  return (
    <View style={[styles.wrap, { aspectRatio: aspect }]}>
      <Image
        source={{ uri: imageUri }}
        style={styles.image}
        resizeMode="stretch"
        onLoad={handleLoad}
      />
      {showOverlays && overlays.length > 0 && (
        <Svg
          style={StyleSheet.absoluteFill}
          width="100%"
          height="100%"
          viewBox={`0 0 ${VB_WIDTH} ${vbHeight}`}
          pointerEvents="none"
        >
          {overlays.map((o, idx) => {
            const cx = o.x * VB_WIDTH;
            const cy = o.y * vbHeight;
            const r = Math.max(11, o.r * VB_WIDTH * 1.15);

            let stroke = COLORS.success;
            let fill = 'rgba(16, 185, 129, 0.25)';
            if (o.status === 'wrong') {
              stroke = COLORS.danger;
              fill = 'rgba(239, 68, 68, 0.28)';
            } else if (o.status === 'expected') {
              stroke = COLORS.primary;
              fill = 'rgba(37, 99, 235, 0.16)';
            } else if (o.status === 'duplicate') {
              stroke = COLORS.warning;
              fill = 'rgba(245, 158, 11, 0.28)';
            } else if (o.status === 'blank') {
              stroke = COLORS.textMuted;
              fill = 'rgba(148, 163, 184, 0.18)';
            } else if (o.status === 'sbd') {
              stroke = COLORS.accent;
              fill = 'rgba(14, 165, 233, 0.22)';
            }

            return (
              <Circle
                key={idx}
                cx={cx}
                cy={cy}
                r={r}
                stroke={stroke}
                strokeWidth={6}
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
    backgroundColor: COLORS.darkBg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
