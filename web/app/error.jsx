'use client';
export default function ErrorPage({ reset }) {
  return (
    <main className="startup">
      <h1>Aplikaci nelze zobrazit</h1>
      <p>Zkuste obnovit stránku nebo kontaktujte správce.</p>
      <button onClick={reset}>Zkusit znovu</button>
    </main>
  );
}
