import { FONT_FILES } from '@/constants/theme';
import { useFonts } from 'expo-font';
import { DialogProvider } from '@/components/app-dialog';
import ErrorBoundary from '@/components/error-boundary';
import SplashOverlay from '@/components/splash-overlay';
import { logEvent, logScreenView } from '@/services/analytics';
import { loadThemePreference } from '@/services/theme-preference';
import { emit } from '@/services/mascot/events';
import { touched } from '@/services/mascot/scheduler';
import { loadFriendsLevel } from '@/services/mascot/settings';
import { MascotOverlay } from '@/components/mascot/mascot-overlay';
import '@/services/i18n';
import { Stack, usePathname, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { AppState, Platform, View, type AppStateStatus } from 'react-native';
import 'react-native-reanimated';
import { SessionProvider, useSession } from './ctx';

// Hold the splash screen until fonts are loaded and the app is ready to render.
SplashScreen.preventAutoHideAsync();

if (Platform.OS === 'web') {
  require('react-native-web');
}

export const unstable_settings = {
  // Ensure that reloading on `/modal` keeps a back button present.
  initialRouteName: '(tabs)',
};

function Root() {
  const { session, isLoading, user } = useSession();
  const segments = useSegments();
  const router = useRouter();
  const [overlayHidden, setOverlayHidden] = useState(false);
  const pathname = usePathname();

  // Retention signal. Deliberately NOT gated on a signed-in user — an open
  // that ends at the login screen is exactly the one worth counting.
  //
  // A cold launch is only part of the picture: on mobile people background
  // and resume the app far more often than they relaunch it, so counting
  // launches alone undercounts active users. The AppState listener treats a
  // resume after SESSION_GAP_MS as a new open, which is the usual definition
  // of a session boundary.
  useEffect(() => {
    const SESSION_GAP_MS = 30 * 60 * 1000;
    let lastActiveAt = Date.now();

    logEvent('app_open', 'cold_launch');
    emit('app.opened', { cold: true });

    let wasBackground = false;
    const handleChange = (next: AppStateStatus) => {
      if (next === 'active') {
        if (wasBackground) emit('app.opened', { cold: false });
        wasBackground = false;
        if (Date.now() - lastActiveAt >= SESSION_GAP_MS) {
          logEvent('app_open', 'resume');
        }
      } else {
        if (next === 'background') wasBackground = true;
        // Stamp on the way out, so the gap measures time spent away.
        lastActiveAt = Date.now();
      }
    };

    const sub = AppState.addEventListener('change', handleChange);
    return () => sub.remove();
  }, []);

  // Screen views, also ungated: without these a tab nobody opens looks
  // identical to a tab nobody taps a book in.
  useEffect(() => {
    if (pathname) logScreenView(pathname);
    if (pathname) emit('screen.focused', { screen: pathname });
  }, [pathname]);

  // Fonts are already loaded by the time Root mounts (see RootLayout below),
  // so hand off from the native splash to the JS-rendered animated overlay
  // immediately — both share the same background + mark, so there's no flash.
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  useEffect(() => {
    // Log presence, never the session itself — a Supabase Session carries
    // access_token and refresh_token, and this line ran on every navigation
    // change, writing live credentials into device/browser logs.
    if (__DEV__) console.log('[Layout] useEffect — isLoading:', isLoading, 'hasSession:', !!session, 'user:', user?.uid ?? 'null', 'segments:', segments);
    if (isLoading) {
      if (__DEV__) console.log('[Layout] Still loading storage, waiting...');
      return;
    }

    const inAuthGroup = segments[0] === '(auth)';
    const inOnboarding = segments[0] === 'onboarding';
    // Modal/stack screens that can legitimately sit on top of any page — don't redirect while they are focused.
    const inModal = (['book-details', 'book-list', 'books-grid', 'settings', 'catalog-ingestion', 'book-triage', 'book-triage-list', 'book-tags-admin'] as string[]).includes(segments[0] as string);

    if (!session) {
      if (__DEV__) console.log('[Layout] No session → redirecting to login');
      if (!inAuthGroup) router.replace('/(auth)/login');
      return;
    }

    // Wait for user profile to load before making onboarding decisions
    if (!user) {
      if (__DEV__) console.log('[Layout] Session exists but user doc not yet loaded, waiting...');
      return;
    }

    // undefined (existing users) or true = onboarding done
    const onboardingDone = user.onboardingComplete !== false;
    if (__DEV__) console.log('[Layout] onboardingDone:', onboardingDone, 'inAuthGroup:', inAuthGroup, 'inOnboarding:', inOnboarding);

    if (inAuthGroup) {
      router.replace(onboardingDone ? '/' : '/onboarding');
      return;
    }

    if (inOnboarding && onboardingDone) {
      router.replace('/');
      return;
    }

    if (!inOnboarding && !inModal && !onboardingDone) {
      router.replace('/onboarding');
    }
  }, [session, isLoading, user, segments, router]);

  return (
    // Watches touches (never claims them) so the friends know when the user is idle.
    <View style={{ flex: 1 }} onStartShouldSetResponderCapture={() => { touched(); return false; }}>
      <Stack>
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="modal" options={{ presentation: 'modal', title: 'Modal' }} />
      <Stack.Screen
        name="book-details"
        options={{
          presentation: 'formSheet',
          // One height only: with two ([0.72, 1.0]) a swipe down from full just
          // dropped to 72% and a second swipe was needed to close.
          sheetAllowedDetents: [0.92],
          sheetGrabberVisible: true,
          sheetCornerRadius: 20,
          sheetExpandsWhenScrolledToEdge: false,
          headerShown: false,
        }}
      />
      <Stack.Screen
        name="book-list"
        options={{
          presentation: 'card',
          headerShown: false,
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
        }}
      />
      <Stack.Screen
        name="books-grid"
        options={{
          presentation: 'card',
          headerShown: false,
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
        }}
      />
      <Stack.Screen
        name="settings"
        options={{
          presentation: 'card',
          headerShown: false,
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
        }}
      />
      <Stack.Screen
        name="catalog-ingestion"
        options={{
          presentation: 'card',
          headerShown: false,
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
        }}
      />
      <Stack.Screen
        name="book-triage"
        options={{
          presentation: 'card',
          headerShown: false,
          gestureEnabled: true,
          fullScreenGestureEnabled: false,
        }}
      />
      <Stack.Screen
        name="book-triage-list"
        options={{
          presentation: 'card',
          headerShown: false,
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
        }}
      />
      <Stack.Screen
        name="book-tags-admin"
        options={{
          presentation: 'card',
          headerShown: false,
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
        }}
      />
      </Stack>
      {/* Friends' global front layer: never takes touches. */}
      <MascotOverlay screen={pathname ?? '/'} />
      {!overlayHidden && (
        <SplashOverlay ready={!isLoading} onHidden={() => setOverlayHidden(true)} />
      )}
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_FILES);

  // The saved light/dark choice is read before the first render so the app
  // never flashes the wrong theme.
  const [themeReady, setThemeReady] = useState(false);
  useEffect(() => {
    void Promise.all([loadThemePreference(), loadFriendsLevel()]).finally(() => setThemeReady(true));
  }, []);

  // Keep rendering null (behind the splash screen) until fonts are ready.
  // Splash is then hidden by Root once auth state is also resolved.
  // On iOS this resolves almost instantly since ui-rounded is a system font.
  if ((!fontsLoaded && !fontError) || !themeReady) return null;

  // The boundary sits OUTSIDE SessionProvider so that a crash in the provider
  // itself (session restore, the realtime subscription) is caught too, rather
  // than escaping above the only thing that could report it.
  return (
    <ErrorBoundary context="RootLayout">
      <SessionProvider>
        <DialogProvider>
          <Root />
        </DialogProvider>
      </SessionProvider>
    </ErrorBoundary>
  );
}
