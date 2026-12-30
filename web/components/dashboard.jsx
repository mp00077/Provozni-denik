'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Icon from './icons.jsx';
import Modal from './modal.jsx';
import Loading from '../app/loading.jsx';
import { api, dateTime } from './api.mjs';
import { localVisitTime } from './visit-time.mjs';
const VisitDialog = dynamic(() => import('./visit-dialog.jsx'), { loading: () => <Loading /> });
const HistoryDialog = dynamic(() => import('./history-dialog.jsx'), { loading: () => <Loading /> });
const AboutDialog = dynamic(() => import('./about-dialog.jsx'), { loading: () => <Loading /> });
const UsersDialog = dynamic(() => import('./users-dialog.jsx'), { loading: () => <Loading /> });
const roleNames = { admin: 'Správce', operator: 'Operátor', auditor: 'Auditor' };

function Login({ onLogin, authentik }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const data = new FormData(event.currentTarget);
    try {
      const result = await api('login', {
        method: 'POST',
        data: { username: data.get('username'), password: data.get('password') },
      });
      onLogin(result.user);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <section className="login-intro">
        <div className="login-brand">
          <img src="/icon.png" width="56" height="56" alt="" />
          <span>PROVOZNÍ DENÍK</span>
        </div>
        <div>
          <span className="eyebrow">SPRÁVA SERVEROVNY</span>
          <h1>
            Každý přístup.
            <br />
            Přehledně zaznamenaný.
          </h1>
          <p>Evidence návštěv, aktuální přítomnost a dohledatelná historie změn na jednom místě.</p>
        </div>
        <p className="login-footer">Evidence přístupů do serverovny</p>
      </section>
      <section className="login-form">
        <div className="login-box">
          <span className="eyebrow">VÍTEJTE ZPĚT</span>
          <h2>Přihlášení do deníku</h2>
          {authentik && (
            <>
              <button
                className="primary full-width"
                onClick={() => window.location.assign('/api/authentik/start')}
              >
                Pokračovat přes authentik
              </button>
              {['failed', 'denied'].includes(
                new URLSearchParams(window.location.search).get('sso'),
              ) && (
                <p role="alert" className="error">
                  Přihlášení přes authentik se nezdařilo. Ověřte propojení účtu u správce.
                </p>
              )}
            </>
          )}
          <p className="muted">Pokračujte svým účtem operátora.</p>
          <form onSubmit={submit}>
            <fieldset disabled={busy} className="form-fields">
              <label>
                Uživatelské jméno
                <input name="username" autoComplete="username" required maxLength={100} autoFocus />
              </label>
              <label>
                Heslo
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={1024}
                />
              </label>
            </fieldset>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button className="primary full-width" disabled={busy}>
              {busy ? 'Přihlašuji…' : 'Přihlásit se'}
              <Icon name="arrow" />
            </button>
          </form>
          <div className="login-note">
            <Icon name="shield" />
            <p>Každá změna se zapisuje pod přihlášeným účtem.</p>
          </div>
        </div>
      </section>
    </main>
  );
}

export default function Dashboard() {
  const [authentik, setAuthentik] = useState(false);
  const [ready, setReady] = useState(false),
    [user, setUser] = useState(null),
    [visits, setVisits] = useState([]);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [query, setQuery] = useState(''),
    [openOnly, setOpenOnly] = useState(false),
    [selectedId, setSelectedId] = useState(null);
  const [dialog, setDialog] = useState(null),
    [busy, setBusy] = useState(false),
    [defaultRoom, setDefaultRoom] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api('session', { signal: controller.signal })
      .then((result) => {
        setUser(result.user);
        setAuthentik(result.authentik === true);
        if (window.location.search === '?sso=success') window.history.replaceState(null, '', '/');
      })
      .catch((error) => {
        if (error.status === 401 && error.authentik && !controller.signal.aborted) {
          setAuthentik(true);
          if (!new URLSearchParams(window.location.search).has('sso'))
            window.location.replace('/api/authentik/start?silent=1');
        }
        if (error.name !== 'AbortError' && error.status !== 401) setError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setReady(true);
      });
    try {
      setDefaultRoom(localStorage.getItem('denik.defaultRoom') || '');
    } catch {
      /* storage disabled */
    }
    return () => controller.abort();
  }, []);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api('visits');
      setVisits(result.visits);
    } catch (error) {
      setError(error.message);
      if (error.status === 401) {
        setUser(null);
        setVisits([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (!user) return;
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, [user, refresh]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  const filtered = useMemo(
    () =>
      visits.filter(
        (visit) =>
          (!openOnly || !visit.departed_at) &&
          [visit.person, visit.room, visit.purpose, visit.escort]
            .join(' ')
            .toLocaleLowerCase('cs')
            .includes(query.trim().toLocaleLowerCase('cs')),
      ),
    [visits, query, openOnly],
  );
  const selected = filtered.find((visit) => visit.id === selectedId);
  const canWrite = user && user.role !== 'auditor';
  const present = new Set(visits.filter((v) => !v.departed_at).map((v) => v.person)).size;
  const closed = visits.filter((v) => v.departed_at).length;
  async function saved(message) {
    setDialog(null);
    setNotice(message);
    await refresh();
  }
  const [departureTime, setDepartureTime] = useState('');
  async function depart() {
    if (!selected || busy) return;
    setBusy(true);
    setError('');
    try {
      if (!departureTime) throw new Error('Vyplňte datum a čas odchodu.');
      await api(`visits/${selected.id}/departure`, {
        method: 'POST',
        data: { departed_at: new Date(departureTime).toISOString() },
      });
      await saved('Odchod byl zapsán.');
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    try {
      await api('logout', { method: 'POST' });
      if (authentik) window.history.replaceState(null, '', '/?sso=manual');
      setUser(null);
      setVisits([]);
      setDialog(null);
      setSelectedId(null);
      setError('');
    } catch (error) {
      setError(error.message);
    }
  }
  async function download(kind) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/${kind}`, {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (!response.ok) throw new Error((await response.json()).error);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = kind === 'export' ? 'provozni-denik.csv' : 'provozni-denik-zaloha.json';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(
        kind === 'export'
          ? 'CSV export byl připraven ke stažení.'
          : 'Záloha evidence byla připravena ke stažení.',
      );
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  if (!ready) return <Loading />;
  if (!user)
    return (
      <>
        <Login onLogin={setUser} authentik={authentik} />
        {error && (
          <div className="global-error" role="alert">
            {error}
          </div>
        )}
      </>
    );
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Přejít na evidenci
      </a>
      <aside className="sidebar">
        <a className="brand" href="/">
          <img src="/icon.png" width="42" height="42" alt="" />
          <span>
            Provozní deník<small>SPRÁVA SERVEROVNY</small>
          </span>
        </a>
        <div className="nav-group">
          <span className="nav-label">PRACOVNÍ PROSTOR</span>
          <button
            className="nav-item active"
            onClick={() => document.getElementById('main').focus()}
          >
            <Icon name="grid" />
            Přehled návštěv<span className="nav-count">{visits.length}</span>
          </button>
        </div>
        <div className="nav-group">
          <span className="nav-label">NÁSTROJE</span>
          {user.role === 'admin' && (
            <button className="nav-item" onClick={() => setDialog('users')}>
              <Icon name="users" />
              Správa uživatelů
            </button>
          )}
          <button className="nav-item" onClick={() => download('export')} disabled={busy}>
            <Icon name="download" />
            Export CSV
          </button>
          {user.role === 'admin' && (
            <button className="nav-item" onClick={() => download('backup')} disabled={busy}>
              <Icon name="shield" />
              Záloha evidence
            </button>
          )}
          <button className="nav-item" onClick={() => setDialog('settings')}>
            <Icon name="settings" />
            Nastavení
          </button>
          <button className="nav-item" onClick={() => setDialog('about')}>
            <Icon name="info" />O aplikaci
          </button>
        </div>
        <div className="sidebar-bottom">
          <div className="user-card">
            <span className="avatar">{user.name.slice(0, 2).toLocaleUpperCase('cs')}</span>
            <span>
              <strong>{user.name}</strong>
              <small>{roleNames[user.role]}</small>
            </span>
          </div>
          <button className="nav-item" onClick={logout}>
            <Icon name="logout" />
            Odhlásit se
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span>
            <span className="breadcrumb">Pracovní prostor</span>
            <span className="breadcrumb-divider">/</span>Evidence návštěv
          </span>
          <span className="server-state">
            <span className="status-dot" />
            Přihlášený účet
          </span>
        </header>
        <main id="main" tabIndex={-1}>
          <section className="page-heading">
            <div>
              <span className="eyebrow">EVIDENCE PŘÍSTUPŮ</span>
              <h1>Provozní deník</h1>
              <p>Přehled návštěv a přítomných osob ve vaší serverovně.</p>
            </div>
            {canWrite && (
              <button className="primary" onClick={() => setDialog('arrival')}>
                <Icon name="plus" />
                Zapsat příchod
              </button>
            )}
          </section>
          <div className="metrics">
            {[
              [present, 'Aktuálně přítomné osoby', 'users', 'teal'],
              [visits.length, 'Celkem evidovaných návštěv', 'grid', 'blue'],
              [closed, 'Uzavřené návštěvy', 'check', 'slate'],
            ].map(([count, title, icon, color]) => (
              <section className="metric" key={title}>
                <div>
                  <span className="metric-label">{title}</span>
                  <strong>{loading && !visits.length ? '—' : count}</strong>
                </div>
                <span className={`metric-icon ${color}`}>
                  <Icon name={icon} size={23} />
                </span>
              </section>
            ))}
          </div>
          {error && (
            <div className="error" role="alert">
              {error}
              <button onClick={refresh} disabled={loading}>
                Zkusit znovu
              </button>
            </div>
          )}
          {notice && (
            <div className="notice" role="status">
              <Icon name="check" />
              {notice}
            </div>
          )}
          <section className="records">
            <div className="records-heading">
              <div>
                <h2>Evidence návštěv</h2>
                <p>Příchody, odchody a dohledatelná historie každého záznamu.</p>
              </div>
              <button onClick={refresh} disabled={loading}>
                <Icon name="refresh" />
                {loading ? 'Načítám…' : 'Obnovit'}
              </button>
            </div>
            <div className="filters">
              <label className="search">
                <Icon name="search" />
                <input
                  aria-label="Hledat návštěvy"
                  placeholder="Hledat osobu, serverovnu nebo účel…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <button
                    className="icon-button"
                    onClick={() => setQuery('')}
                    aria-label="Vymazat hledání"
                  >
                    <Icon name="close" size={16} />
                  </button>
                )}
              </label>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={openOnly}
                  onChange={(e) => setOpenOnly(e.target.checked)}
                />
                Pouze přítomné osoby
              </label>
            </div>
            <div className="table-wrap">
              <table>
                <caption className="sr-only">
                  Návštěvy serverovny. Vyberte návštěvu pro odchod, opravu nebo historii.
                </caption>
                <thead>
                  <tr>
                    <th>Výběr</th>
                    <th>Osoba</th>
                    <th>Serverovna</th>
                    <th>Účel návštěvy</th>
                    <th>Příchod</th>
                    <th>Odchod</th>
                    <th>Stav</th>
                    <th>Zapsal</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((visit) => (
                    <tr
                      key={visit.id}
                      className={selected?.id === visit.id ? 'selected' : ''}
                      onClick={() => setSelectedId(visit.id)}
                    >
                      <td>
                        <input
                          type="radio"
                          name="visit"
                          aria-label={`Vybrat návštěvu ${visit.person}, číslo ${visit.id}`}
                          checked={selected?.id === visit.id}
                          onChange={() => setSelectedId(visit.id)}
                        />
                      </td>
                      <td>
                        <strong className="person">{visit.person}</strong>
                        <span className="cell-secondary">
                          #{visit.id}
                          {visit.escort ? ` · Doprovod: ${visit.escort}` : ''}
                        </span>
                      </td>
                      <td>
                        <span className="room-badge">{visit.room}</span>
                      </td>
                      <td className="purpose">{visit.purpose}</td>
                      <td className="time-cell">{dateTime(visit.arrived_at)}</td>
                      <td className="time-cell">{dateTime(visit.departed_at)}</td>
                      <td>
                        <span className={`badge ${visit.departed_at ? 'closed' : 'present'}`}>
                          <span className="status-dot" />
                          {visit.departed_at ? 'Uzavřeno' : 'Přítomen'}
                        </span>
                      </td>
                      <td>{visit.created_by}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {(!filtered.length || (loading && !visits.length)) && (
              <div className="empty" role="status">
                <span className="empty-icon">
                  <Icon name={loading ? 'refresh' : 'grid'} size={28} />
                </span>
                <h3>
                  {loading
                    ? 'Načítám záznamy…'
                    : visits.length
                      ? 'Žádné odpovídající návštěvy'
                      : 'Vaše evidence začíná zde'}
                </h3>
                <p>
                  {loading
                    ? 'Připravuji aktuální přehled.'
                    : visits.length
                      ? 'Změňte hledání nebo vypněte filtr přítomných osob.'
                      : 'První návštěvu přidáte tlačítkem Zapsat příchod.'}
                </p>
              </div>
            )}
            <footer className="records-footer">
              <div className="record-actions">
                {canWrite && (
                  <>
                    <button
                      disabled={!selected || !!selected.departed_at || busy}
                      onClick={() => {
                        setDepartureTime(localVisitTime());
                        setError('');
                        setDialog('departure');
                      }}
                    >
                      <Icon name="arrow" size={17} />
                      Zapsat odchod
                    </button>
                    <button disabled={!selected || busy} onClick={() => setDialog('correction')}>
                      <Icon name="edit" size={17} />
                      Opravit
                    </button>
                  </>
                )}
                <button disabled={!selected} onClick={() => setDialog('history')}>
                  <Icon name="history" size={17} />
                  Historie
                </button>
              </div>
              <span>
                Zobrazeno {filtered.length} z {visits.length}
              </span>
            </footer>
          </section>
          <footer className="page-footer">
            <span>
              <Icon name="shield" size={15} />
              Změny se ukládají s auditní historií.
            </span>
            <span>Časové pásmo: Europe/Prague</span>
          </footer>
        </main>
      </div>
      {(dialog === 'arrival' || (dialog === 'correction' && selected)) && (
        <VisitDialog
          visit={dialog === 'correction' ? selected : null}
          defaultRoom={defaultRoom}
          onClose={() => setDialog(null)}
          onSaved={saved}
        />
      )}
      {dialog === 'history' && selected && (
        <HistoryDialog visit={selected} onClose={() => setDialog(null)} />
      )}
      {dialog === 'about' && <AboutDialog onClose={() => setDialog(null)} />}
      {dialog === 'users' && user.role === 'admin' && (
        <UsersDialog currentUser={user} onClose={() => setDialog(null)} />
      )}
      {dialog === 'departure' && selected && (
        <Modal
          title="Zapsat odchod"
          description={`Ukončit návštěvu osoby ${selected.person}?`}
          busy={busy}
          onClose={() => setDialog(null)}
        >
          <label>
            Datum a čas odchodu *
            <input
              type="datetime-local"
              step="1"
              required
              disabled={busy}
              value={departureTime}
              onChange={(event) => setDepartureTime(event.target.value)}
            />
          </label>
          <p>Čas lze upravit. Událost bude součástí auditní historie.</p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <footer className="modal-actions">
            <button disabled={busy} onClick={() => setDialog(null)}>
              Zrušit
            </button>
            <button className="primary" disabled={busy} onClick={depart}>
              {busy ? 'Ukládám…' : 'Potvrdit odchod'}
            </button>
          </footer>
        </Modal>
      )}
      {dialog === 'settings' && (
        <Modal
          title="Nastavení"
          description="Výchozí hodnoty pro tento prohlížeč."
          onClose={() => setDialog(null)}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const value = new FormData(event.currentTarget).get('room').trim();
              try {
                localStorage.setItem('denik.defaultRoom', value);
                setDefaultRoom(value);
                setDialog(null);
                setNotice('Nastavení bylo uloženo.');
              } catch {
                setError('Prohlížeč nepovoluje uložení nastavení.');
              }
            }}
          >
            <label>
              Výchozí serverovna
              <input
                name="room"
                maxLength={150}
                defaultValue={defaultRoom}
                placeholder="Např. Serverovna A"
              />
            </label>
            <p className="muted small">Tato hodnota se předvyplní při příštím zápisu příchodu.</p>
            <footer className="modal-actions">
              <button type="button" onClick={() => setDialog(null)}>
                Zrušit
              </button>
              <button className="primary">Uložit nastavení</button>
            </footer>
          </form>
        </Modal>
      )}
    </div>
  );
}
