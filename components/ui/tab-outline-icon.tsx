import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

// Outline tab icons with a medium-bold stroke (1.8; 2.2 felt harsh, Ionicons'
// fixed line is ~1.5), for Android and web. Ionicons is a font, so its line
// weight can't change; iOS uses SF Symbols with weight="semibold". 24×24 grid.
export type TabOutlineName = 'house' | 'safari' | 'person';

export function TabOutlineIcon({ name, size = 24, color, strokeWidth = 1.8 }: {
  name: TabOutlineName;
  size?: number;
  color: string;
  strokeWidth?: number;
}) {
  const stroke = { stroke: color, strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'house' && (
        <>
          <Path d="M3 11.2 12 3.8l9 7.4" {...stroke} />
          <Path d="M5.6 9.6v9.4a1.4 1.4 0 0 0 1.4 1.4h3V15h4v5.4h3a1.4 1.4 0 0 0 1.4-1.4V9.6" {...stroke} />
        </>
      )}
      {name === 'safari' && (
        <>
          <Circle cx={12} cy={12} r={9} {...stroke} />
          <Path d="M15.6 8.4 13.5 13.5 8.4 15.6 10.5 10.5z" {...stroke} />
        </>
      )}
      {name === 'person' && (
        <>
          <Circle cx={12} cy={7.8} r={3.8} {...stroke} />
          <Path d="M4.6 20.4c.5-3.9 3.6-6.6 7.4-6.6s6.9 2.7 7.4 6.6z" {...stroke} />
        </>
      )}
    </Svg>
  );
}
