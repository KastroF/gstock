import React from 'react';
import { Text, View } from 'react-native';
import { Logo } from '../components/ui';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSession } from '../store/session';
import { colors, font } from '../theme/tokens';
import LanguageScreen from '../screens/LanguageScreen';
import WelcomeScreen from '../screens/WelcomeScreen';
import LoginScreen from '../screens/LoginScreen';
import RegisterScreen from '../screens/RegisterScreen';
import PendingScreen from '../screens/PendingScreen';
import HomeScreen from '../screens/HomeScreen';
import ProductFormScreen from '../screens/ProductFormScreen';
import ProductDetailScreen from '../screens/ProductDetailScreen';
import SupplyFormScreen from '../screens/SupplyFormScreen';
import SuppliesScreen from '../screens/SuppliesScreen';
import SupplyDetailScreen from '../screens/SupplyDetailScreen';
import SaleScreen from '../screens/SaleScreen';
import SalesScreen from '../screens/SalesScreen';
import SaleDetailScreen from '../screens/SaleDetailScreen';
import GapsScreen from '../screens/GapsScreen';
import OutboxScreen from '../screens/OutboxScreen';
import InventoryScreen from '../screens/InventoryScreen';
import CustomersScreen from '../screens/CustomersScreen';
import CustomerDetailScreen from '../screens/CustomerDetailScreen';
import SettingsScreen from '../screens/SettingsScreen';
import ExpensesScreen from '../screens/ExpensesScreen';
import DashboardScreen from '../screens/DashboardScreen';
import TablesScreen from '../screens/TablesScreen';
import TabScreen from '../screens/TabScreen';

export type AuthStackParams = { Welcome: undefined; Login: undefined; Register: undefined };

// Une seule pile typée : les écrans d'authentification y reçoivent leur `navigation`.
export type RootParams = AuthStackParams & {
  Language: undefined;
  Pending: undefined;
  Home: undefined;
  ProductForm: undefined;
  ProductDetail: { id: string; created?: boolean };
  SupplyForm: { productId?: string } | undefined;
  Supplies: { notice?: string } | undefined;
  SupplyDetail: { id: string };
  Sale: undefined;
  Sales: undefined;
  SaleDetail: { id: string };
  Gaps: undefined;
  Outbox: undefined;
  Inventory: undefined;
  Customers: undefined;
  CustomerDetail: { id: string };
  Settings: undefined;
  Expenses: undefined;
  Dashboard: undefined;
  Tables: undefined;
  Tab: { clientId: string };
};
const Stack = createNativeStackNavigator<RootParams>();

/**
 * L'état de la session choisit la pile affichée :
 *  pas de langue → choix de la langue ; pas de compte → accueil/inscription ;
 *  compte non actif → suivi de la demande ; compte actif → espace commercial.
 */
export default function RootNavigator() {
  const { ready, language, user } = useSession();
  if (!ready) {
    return (
      // Prolonge l'écran de démarrage natif (même fond, même logo) le temps de rouvrir la session.
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.violet, gap: 6 }}>
        <Logo size={160} animated />
        <Text style={[{ color: '#fff', fontSize: 34, letterSpacing: 0.5 }, font.heavy]}>G-STOCK</Text>
      </View>
    );
  }
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      {!language ? (
        <Stack.Screen name="Language" component={LanguageScreen} />
      ) : !user ? (
        <>
          <Stack.Screen name="Welcome" component={WelcomeScreen} />
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="Register" component={RegisterScreen} />
        </>
      ) : user.status !== 'ACTIVE' ? (
        <Stack.Screen name="Pending" component={PendingScreen} />
      ) : (
        <>
          <Stack.Screen name="Home" component={HomeScreen} />
          <Stack.Screen name="ProductForm" component={ProductFormScreen} />
          <Stack.Screen name="ProductDetail" component={ProductDetailScreen} />
          <Stack.Screen name="SupplyForm" component={SupplyFormScreen} />
          <Stack.Screen name="Supplies" component={SuppliesScreen} />
          <Stack.Screen name="SupplyDetail" component={SupplyDetailScreen} />
          <Stack.Screen name="Sale" component={SaleScreen} />
          <Stack.Screen name="Sales" component={SalesScreen} />
          <Stack.Screen name="SaleDetail" component={SaleDetailScreen} />
          <Stack.Screen name="Gaps" component={GapsScreen} />
          <Stack.Screen name="Outbox" component={OutboxScreen} />
          <Stack.Screen name="Inventory" component={InventoryScreen} />
          <Stack.Screen name="Customers" component={CustomersScreen} />
          <Stack.Screen name="CustomerDetail" component={CustomerDetailScreen} />
          <Stack.Screen name="Settings" component={SettingsScreen} />
          <Stack.Screen name="Expenses" component={ExpensesScreen} />
          <Stack.Screen name="Dashboard" component={DashboardScreen} />
          <Stack.Screen name="Tables" component={TablesScreen} />
          <Stack.Screen name="Tab" component={TabScreen} />
        </>
      )}
    </Stack.Navigator>
  );
}
