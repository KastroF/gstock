import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import './src/i18n';
import { SessionProvider } from './src/store/session';
import RootNavigator from './src/navigation/RootNavigator';
import OutboxRunner from './src/offline/OutboxRunner';

export default function App() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <OutboxRunner />
        <NavigationContainer>
          <RootNavigator />
        </NavigationContainer>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
