import { auth, signIn } from '@/auth';
import Card from '@/components/Card';
import NewCallForm from '@/components/NewCallForm';

export const dynamic = 'force-dynamic';

export default async function NewCall() {
  const session = await auth();
  return (
    <main className="mx-auto max-w-3xl px-4 pt-10">
      <Card className="p-6 sm:p-8">
        <h1 className="text-3xl font-bold">Make a call</h1>
        {session?.user ? (
          <NewCallForm />
        ) : (
          <form
            className="mt-6"
            action={async () => {
              'use server';
              await signIn('google', { redirectTo: '/call/new' });
            }}
          >
            <p className="text-muted">Sign in so we can keep calls to one a day per person.</p>
            <button className="mt-4 rounded-full bg-accent px-7 py-3.5 font-semibold text-white">Sign in with Google</button>
          </form>
        )}
      </Card>
    </main>
  );
}
