import { Platform } from 'react-native';

/**
 * URL de l'API. En développement : la machine hôte (10.0.2.2 depuis
 * l'émulateur Android). En production : le service Render.
 */
const DEV_API = Platform.OS === 'android' ? 'http://10.0.2.2:4000/api/v1' : 'http://localhost:4000/api/v1';
const PROD_API = 'https://gstock-2lvk.onrender.com/api/v1';

export const API_URL = __DEV__ ? DEV_API : PROD_API;
