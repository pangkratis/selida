import { Colors, Elevation } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

/** Current scheme, its colours and its elevation styles in one call. */
export function useTheme() {
  const scheme = useColorScheme() ?? 'light';
  return { scheme, colors: Colors[scheme], elevation: Elevation[scheme] };
}
