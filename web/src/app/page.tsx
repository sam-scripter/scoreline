// Temporary home page for Phase 0. Replaced by the real landing page in Phase 3.
// A Server Component (the default in the App Router): rendered on the server,
// so it ships no JavaScript to the browser.
export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-5xl font-bold tracking-tight">Scoreline</h1>
      <p className="max-w-md text-lg text-gray-500">
        Football match probabilities from a statistical model. Coming soon.
      </p>
    </main>
  );
}