import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { generateQrMatrix } from '../utils/qrCode';
import { colors } from '../theme/designTokens';

interface QrCodeMatrixProps {
  value: string;
  size?: number;
  color?: string;
  backgroundColor?: string;
  quietZoneModules?: number;
}

/**
 * Hiển thị mã QR thật (có thể quét bằng camera điện thoại) bằng View thuần,
 * tương thích 100% iOS, Android và Web không cần cài thêm thư viện native/SVG.
 */
export const QrCodeMatrix: React.FC<QrCodeMatrixProps> = ({
  value,
  size = 184,
  color = colors.espressoDark,
  backgroundColor = '#FFFFFF',
  quietZoneModules = 3,
}) => {
  const matrix = useMemo(() => generateQrMatrix(value), [value]);
  const count = matrix.length;
  const cellSize = Math.max(4, Math.floor(size / (count + quietZoneModules * 2)));
  const quietPx = cellSize * quietZoneModules;
  const gridPx = count * cellSize;

  // Gom các ô đen liên tiếp trên cùng một hàng để giảm số View và tránh khe hở subpixel
  const rows = useMemo(
    () =>
      matrix.map((row) => {
        const segments: Array<{ dark: boolean; span: number }> = [];
        let i = 0;
        while (i < row.length) {
          const dark = row[i];
          let span = 1;
          while (i + span < row.length && row[i + span] === dark) {
            span++;
          }
          segments.push({ dark, span });
          i += span;
        }
        return segments;
      }),
    [matrix]
  );

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Mã QR check-in ${value}`}
      style={[
        styles.wrapper,
        {
          backgroundColor,
          padding: quietPx,
          width: gridPx + quietPx * 2,
          height: gridPx + quietPx * 2,
        },
      ]}
    >
      {rows.map((segments, rIdx) => (
        <View key={rIdx} style={{ flexDirection: 'row', width: gridPx, height: cellSize }}>
          {segments.map((seg, sIdx) => (
            <View
              key={sIdx}
              style={{
                width: seg.span * cellSize,
                height: cellSize,
                backgroundColor: seg.dark ? color : backgroundColor,
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(44, 24, 16, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default QrCodeMatrix;
