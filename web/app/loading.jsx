export default function Loading() {
  return (
    <main className="startup" role="status">
      <img src="/icon.png" width="64" height="64" alt="" />
      <h1>Provozní deník</h1>
      <p>Načítá se aplikace…</p>
      <span className="loader" />
    </main>
  );
}
