import { Redirect } from 'expo-router';
import { useAuth } from '@/lib/auth';

export default function IndexRoute() {
  const { user, hydrated } = useAuth();
  if (!hydrated) return null;
  return <Redirect href={user ? '/(tabs)' : '/login'} />;
}
