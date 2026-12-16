import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Tabs } from 'expo-router';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Easing, Platform, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HapticTab } from '@/components/haptic-tab';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { TabOutlineIcon, TabOutlineName } from '@/components/ui/tab-outline-icon';
import { getTabBarIslandWidth, TAB_BAR_ISLAND_GAP, TAB_BAR_ISLAND_HEIGHT } from '@/constants/tab-bar';
import { Colors, mixHex } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

/**
 * The focused tab is a soft neutral 56×44 capsule (a light grey tint of the surface) behind a filled
 * glyph in the text colour; no per-tab colour (owner, 2026-12-11: the coloured circle was too
 * loud; Goodreads/Notion/Hypelist pill bars mark the selection in grey). The
 * others show a bold outline glyph in the theme's grey icon color (`theme.icon`, softer than
 * the text color, which looked harsh in bold). Bold: SF Symbols weight on iOS, our own SVG
 * outlines elsewhere (Ionicons' outline font has a fixed thin stroke).
 * A plain background + borderRadius renders the same on iOS and Android (the
 * old iOS-only inset `boxShadow` capsule was what Android drew as a square).
 */
function TabIcon({ name, filledName, focused }: {
  name: TabOutlineName;
  filledName: React.ComponentProps<typeof IconSymbol>['name'];
  focused: boolean;
}) {
  const colorScheme = useColorScheme() ?? 'light';
  const theme = Colors[colorScheme];
  // Light: the theme's icon grey. Dark: that grey pulled 60% toward the text
  // color (≈ #C9D3C9), a soft off-white — plain grey read too dim on the dark bar.
  const inactive = colorScheme === 'dark' ? mixHex(theme.icon, theme.text, 0.6) : theme.icon;
  const selectedFill = mixHex(theme.surface, theme.text, colorScheme === 'dark' ? 0.14 : 0.07);

  return (
    <View style={{ width: 56, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      {/* Mounted only while focused: on Android, switching an existing view's
          background from transparent to a color dropped its borderRadius and
          drew a square. A freshly mounted circle always keeps its rounding. */}
      {focused && (
        <View style={{ position: 'absolute', width: 56, height: 44, borderRadius: 22, backgroundColor: selectedFill }} />
      )}
      {focused ? (
        <IconSymbol size={22} name={filledName} color={theme.text} />
      ) : Platform.OS === 'ios' ? (
        <IconSymbol size={24} name={name} color={inactive} weight="semibold" />
      ) : (
        <TabOutlineIcon size={24} name={name} color={inactive} />
      )}
    </View>
  );
}

/**
 * Custom tab bar renderer instead of a `tabBarStyle` override.
 *
 * react-navigation's own absolute-positioning of `tabBarStyle` doesn't
 * reliably center a fixed-width bar (tried `left:'50%'` + negative margin,
 * then + `transform`, then a pixel `left` computed from screen width — all
 * rendered pinned near the left edge instead of centered). Rendering our own
 * full-width wrapper with `alignItems: 'center'` sidesteps the issue
 * entirely: flexbox centers the fixed-width pill correctly regardless of
 * whatever width react-navigation's container actually resolves to.
 */
function FloatingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const islandWidth = getTabBarIslandWidth(screenWidth);

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: insets.bottom + TAB_BAR_ISLAND_GAP,
        alignItems: 'center',
      }}>
      <View
        style={{
          flexDirection: 'row',
          width: islandWidth,
          height: TAB_BAR_ISLAND_HEIGHT,
          borderRadius: TAB_BAR_ISLAND_HEIGHT / 2,
          backgroundColor: theme.surface,
          // Hairline edge like the outline cards; a softer float shadow than before (0.18).
          borderWidth: 1,
          borderColor: theme.border,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.1,
          shadowRadius: 16,
          elevation: 6,
        }}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const isFocused = state.index === index;
          const activeColor = options.tabBarActiveTintColor ?? theme.tint;
          const inactiveColor = options.tabBarInactiveTintColor ?? theme.tabIconDefault;

          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation.emit({ type: 'tabLongPress', target: route.key });
          };

          return (
            <HapticTab
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel}
              testID={options.tabBarButtonTestID}
              onPress={onPress}
              onLongPress={onLongPress}
              style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              {options.tabBarIcon?.({ focused: isFocused, color: isFocused ? activeColor : inactiveColor, size: 24 })}
            </HapticTab>
          );
        })}
      </View>
    </View>
  );
}

export default function TabLayout() {
  const { t } = useTranslation();
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];
  const { width: screenWidth } = useWindowDimensions();

  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        tabBarActiveTintColor: theme.tint,
        tabBarInactiveTintColor: theme.tabIconDefault,
        headerShown: false,
        // Switching tabs slides whole pages, like a pager: the new screen comes
        // in from the side of the tapped tab and pushes the old one out. Each
        // screen's progress is -1 (left of the active tab), 0 (active) or 1
        // (right); only the two screens involved animate (a skipped middle tab
        // jumps without moving, so it never sweeps across the screen).
        sceneStyleInterpolator: ({ current }) => ({
          sceneStyle: {
            backgroundColor: theme.background,
            transform: [{
              translateX: current.progress.interpolate({
                inputRange: [-1, 0, 1],
                outputRange: [-screenWidth, 0, screenWidth],
              }),
            }],
          },
        }),
        transitionSpec: {
          animation: 'timing',
          config: { duration: 400, easing: Easing.out(Easing.cubic) }, // 650 felt slow (owner, 2026-12-11)
        },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabHome'),
          tabBarIcon: ({ focused }) => (
            <TabIcon name="house" filledName="house.fill" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: t('tabExplore'),
          tabBarIcon: ({ focused }) => (
            <TabIcon name="safari" filledName="safari.fill" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabProfile'),
          tabBarIcon: ({ focused }) => (
            <TabIcon name="person" filledName="person.fill" focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}
