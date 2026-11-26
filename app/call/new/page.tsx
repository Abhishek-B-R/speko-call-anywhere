import { auth, signIn } from '@/auth';
import NewCallForm from '@/components/NewCallForm';

export const dynamic = 'force-dynamic';

export default async function NewCall() {
  const session = await auth();
  return (
    <main className="mx-auto max-w-2xl px-4 pt-16">
      <h1 className="text-3xl font-semibold">Make a call</h1>
      {session?.user ? (
        <NewCallForm />
      ) : (
        <form
          className="mt-8"
          action={async () => {
            'use server';
            await signIn('google', { redirectTo: '/call/new' });
          }}
        >
          <p className="text-zinc-300">Sign in so we can keep calls to one a day per person.</p>
          <button className="mt-4 rounded-full bg-white px-6 py-3 font-medium text-zinc-950">Sign in with Google</button>
        </form>
      )}
    </main>
  );
}
