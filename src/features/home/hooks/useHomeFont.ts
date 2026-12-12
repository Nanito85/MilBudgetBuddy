import { useFonts } from 'expo-font';

import type { FontSet } from '@/components/font-override';

const RAJDHANI: FontSet = {
  medium: 'Rajdhani_500Medium',
  semibold: 'Rajdhani_600SemiBold',
  bold: 'Rajdhani_700Bold',
  sizeScale: 1.1,
};

/** Rajdhani for the Home screen. Returns null (system font) until the files are loaded. */
export function useHomeFont(): FontSet | null {
  const [loaded] = useFonts({
    Rajdhani_500Medium: require('@expo-google-fonts/rajdhani/500Medium/Rajdhani_500Medium.ttf'),
    Rajdhani_600SemiBold: require('@expo-google-fonts/rajdhani/600SemiBold/Rajdhani_600SemiBold.ttf'),
    Rajdhani_700Bold: require('@expo-google-fonts/rajdhani/700Bold/Rajdhani_700Bold.ttf'),
  });
  return loaded ? RAJDHANI : null;
}
