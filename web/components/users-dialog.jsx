'use client';
import { useEffect, useState } from 'react';
import Modal from './modal.jsx';
import Icon from './icons.jsx';
import { api } from './api.mjs';
const roleNames = { admin: 'Správce', operator: 'Operátor', auditor: 'Auditor' };
export default function UsersDialog({ currentUser, onClose }) {
  const [users, setUsers] = useState(null),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false),
    [deleting, setDeleting] = useState(null);
  const [provider, setProvider] = useState('local');
  const [callback, setCallback] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api('users', { signal: controller.signal })
      .then((result) => {
        setUsers(result.users);
        setCallback(result.callback);
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setError(error.message);
      });
    return () => controller.abort();
  }, []);
  async function create(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget,
      input = new FormData(form);
    if (provider === 'local' && input.get('password') !== input.get('confirmPassword')) {
      setError('Zadaná hesla se neshodují.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api('users', {
        method: 'POST',
        data: {
          username: input.get('username'),
          name: input.get('name'),
          role: input.get('role'),
          password: input.get('password'),
          auth_provider: provider,
          directory_upn: input.get('directory_upn'),
          authentik_sub: input.get('authentik_sub'),
        },
      });
      setUsers((previous) =>
        [...previous, result.user].sort((a, b) => a.username.localeCompare(b.username, 'cs')),
      );
      form.reset();
      setProvider('local');
      setNotice(`Uživatel ${result.user.username} byl vytvořen.`);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!deleting || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api(`users/${encodeURIComponent(deleting.username)}`, { method: 'DELETE' });
      setUsers((previous) => previous.filter((user) => user.username !== deleting.username));
      setNotice(`Uživatel ${deleting.username} byl smazán.`);
      setDeleting(null);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  async function saveSubject(event, user) {
    event.preventDefault();
    const subject = new FormData(event.currentTarget).get('authentik_sub');
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api(`users/${encodeURIComponent(user.username)}`, {
        method: 'PATCH',
        data: { authentik_sub: subject },
      });
      setUsers((previous) =>
        previous.map((item) => (item.username === user.username ? result.user : item)),
      );
      setNotice(`Propojení účtu ${user.username} bylo uloženo.`);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Správa uživatelů"
      description="Účty a oprávnění pro přístup do provozního deníku."
      wide
      busy={busy}
      onClose={onClose}
    >
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {!users && !error && <p role="status">Načítám uživatele…</p>}
      {callback && (
        <label>
          Redirect URI pro poskytovatele authentik (Strict)
          <input readOnly value={callback} onFocus={(event) => event.target.select()} />
        </label>
      )}
      {users && (
        <div className="users-layout">
          <section>
            <h3>
              Uživatelské účty <span className="muted">({users.length})</span>
            </h3>
            <ul className="user-list">
              {users.map((user) => (
                <li key={user.username}>
                  <div>
                    <strong>{user.name}</strong>
                    <span className="muted small">
                      {user.auth_provider === 'ad'
                        ? `Active Directory · ${user.directory_upn}`
                        : 'Lokální účet'}
                    </span>
                    <span className="muted small">
                      {user.username} · {roleNames[user.role]}
                      {user.username === currentUser.username ? ' · Váš účet' : ''}
                    </span>
                  </div>
                  <form onSubmit={(event) => saveSubject(event, user)}>
                    <label>
                      authentik sub
                      <input
                        name="authentik_sub"
                        defaultValue={user.authentik_sub || ''}
                        maxLength={255}
                        aria-label={`authentik sub pro ${user.username}`}
                      />
                    </label>
                    <button disabled={busy}>Uložit propojení</button>
                  </form>
                  <button
                    type="button"
                    disabled={busy || user.username === currentUser.username}
                    onClick={() => {
                      setDeleting(user);
                      setError('');
                      setNotice('');
                    }}
                    aria-label={`Smazat účet ${user.username}`}
                  >
                    <Icon name="close" size={16} />
                    Smazat
                  </button>
                </li>
              ))}
            </ul>
            {deleting && (
              <section className="delete-confirm" aria-label="Potvrzení smazání">
                <h3>Smazat účet {deleting.username}?</h3>
                <p>
                  Uživatel ztratí přístup a jeho relace přestanou platit. Historie návštěv zůstane
                  zachovaná.
                </p>
                <div className="record-actions">
                  <button disabled={busy} onClick={() => setDeleting(null)}>
                    Zrušit smazání
                  </button>
                  <button className="danger" disabled={busy} onClick={remove}>
                    {busy ? 'Mažu…' : 'Potvrdit smazání'}
                  </button>
                </div>
              </section>
            )}
          </section>
          <section className="new-user">
            <h3>Nový uživatel</h3>
            <p className="muted small">
              Jméno účtu musí být jedinečné. U AD účtu se heslo v aplikaci neukládá.
            </p>
            <form onSubmit={create}>
              <fieldset disabled={busy} className="form-fields">
                <label>
                  Uživatelské jméno *
                  <input
                    name="username"
                    required
                    maxLength={100}
                    autoComplete="off"
                    placeholder="Např. jnovak"
                  />
                </label>
                <label>
                  Zobrazované jméno
                  <input
                    name="name"
                    maxLength={150}
                    autoComplete="off"
                    placeholder="Např. Jan Novák"
                  />
                </label>
                <label>
                  Role
                  <select name="role" defaultValue="operator">
                    <option value="operator">Operátor — evidence a CSV</option>
                    <option value="auditor">Auditor — čtení a CSV</option>
                    <option value="admin">Správce — všechna oprávnění</option>
                  </select>
                </label>
                <label>
                  Ověření
                  <select
                    name="auth_provider"
                    aria-label="Ověření"
                    value={provider}
                    onChange={(event) => setProvider(event.target.value)}
                  >
                    <option value="local">Lokální heslo</option>
                    <option value="ad">Active Directory (LDAP / LDAPS)</option>
                  </select>
                </label>
                {provider === 'ad' && (
                  <label>
                    AD UPN *
                    <input
                      name="directory_upn"
                      type="text"
                      required
                      maxLength={254}
                      placeholder="novak@firma.cz"
                      autoComplete="off"
                    />
                  </label>
                )}
                {provider === 'local' && (
                  <>
                    <label>
                      Heslo *
                      <input
                        name="password"
                        type="password"
                        required
                        minLength={12}
                        maxLength={1024}
                        autoComplete="new-password"
                      />
                    </label>
                    <label>
                      Potvrzení hesla *
                      <input
                        name="confirmPassword"
                        type="password"
                        required
                        minLength={12}
                        maxLength={1024}
                        autoComplete="new-password"
                      />
                    </label>
                  </>
                )}
                <label>
                  authentik sub (volitelné)
                  <input name="authentik_sub" maxLength={255} />
                </label>
                <button className="primary" disabled={!users}>
                  {busy ? 'Ukládám…' : 'Vytvořit uživatele'}
                </button>
              </fieldset>
            </form>
          </section>
        </div>
      )}
      <footer className="modal-actions">
        <button onClick={onClose} disabled={busy}>
          Zavřít
        </button>
      </footer>
    </Modal>
  );
}
