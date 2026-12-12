import React from 'react';
import { Linking, StyleSheet, Text } from 'react-native';

import { ThemedText, ThemedTextProps } from '@/components/themed-text';
import { useThemeColors } from '@/hooks/use-theme';
import { linkify } from '@/utils/linkify';

/** ThemedText whose web addresses and phone numbers can be tapped. */
export function LinkedText({ children, ...props }: ThemedTextProps) {
  const tc = useThemeColors();
  const nodes = React.Children.map(children, (child) =>
    typeof child !== 'string' ? child : linkify(child).map((p, i) =>
      p.url ? (
        <Text
          key={i}
          accessibilityRole="link"
          onPress={() => { Linking.openURL(p.url!).catch(() => {}); }}
          style={[styles.link, { color: tc.tactical }]}>
          {p.text}
        </Text>
      ) : p.text));
  return <ThemedText {...props}>{nodes}</ThemedText>;
}

const styles = StyleSheet.create({ link: { textDecorationLine: 'underline' } });
