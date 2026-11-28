import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from './AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function ProtectedRoute() {
  const { user, loading, isConfigured } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Verifying secure session…</p>
      </div>
    );
  }

  if (!isConfigured) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <Card className="max-w-lg w-full">
          <CardHeader>
            <div className="flex items-center gap-2 text-amber-600">
              <ShieldAlert className="h-5 w-5" />
              <CardTitle>Supabase Environment Variables Required</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>
              This application connects directly to Supabase from the browser. Add your
              public project credentials to a <code>.env</code> file (or Netlify
              Environment Variables):
            </p>
            <pre className="rounded-lg bg-muted p-3 text-xs font-mono text-foreground overflow-x-auto">
              VITE_SUPABASE_URL=https://your-project-id.supabase.co{'\n'}
              VITE_SUPABASE_ANON_KEY=your-supabase-anon-public-key
            </pre>
            <p>
              See <code>README.md</code> for step-by-step instructions to run the SQL
              migrations and configure Authentication.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
}
