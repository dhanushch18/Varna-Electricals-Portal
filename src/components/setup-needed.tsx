import { AuthCard } from "./auth-card";

export function SetupNeeded() {
  return (
    <AuthCard title="Connect the database">
      <ol className="list-decimal space-y-2 pl-4 text-sm">
        <li>Create a project at supabase.com.</li>
        <li>In its SQL Editor, run the file <code>supabase/setup.sql</code>.</li>
        <li>Copy <code>.env.example</code> to <code>.env.local</code> and fill in the project URL and keys.</li>
        <li>Stop the app and run <code>npm run dev</code> again.</li>
      </ol>
      <p className="mt-3 text-sm text-muted-foreground">README.md explains how to create the first admin.</p>
    </AuthCard>
  );
}
