import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'react-native';
import { AuthProvider } from '../providers/AuthProvider';
import { RegistrationProvider } from '../providers/RegistrationProvider';
import { UserPreferencesProvider, useUserPreferences } from '../providers/UserPreferencesProvider';
import { RootNavigator } from '../navigation/RootNavigator';
import { NewJobPopupProvider } from '../providers/NewJobPopupProvider';
import { Pressable, Text, View } from 'react-native';

const AppStatusBar: React.FC = () => {
  const { appearance } = useUserPreferences();
  return (
    <StatusBar
      barStyle={appearance === 'dark' ? 'light-content' : 'dark-content'}
    />
  );
};

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { crashed: boolean }
> {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidCatch(error: Error) {
    console.error(JSON.stringify({
      type: 'app_crash',
      app: 'energy_hub',
      message: error.message,
      name: error.name,
    }));
  }

  render() {
    if (this.state.crashed) {
      return (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Text style={{ marginBottom: 12 }}>Something went wrong.</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try again"
            onPress={() => this.setState({ crashed: false })}
            style={{ paddingHorizontal: 20, paddingVertical: 10 }}
          >
            <Text>Try again</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <SafeAreaProvider>
        <AuthProvider>
          <RegistrationProvider>
            <UserPreferencesProvider>
              <NewJobPopupProvider>
                <AppStatusBar />
                <RootNavigator />
              </NewJobPopupProvider>
            </UserPreferencesProvider>
          </RegistrationProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </AppErrorBoundary>
  );
}