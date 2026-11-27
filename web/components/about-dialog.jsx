'use client';
import { useEffect, useState } from 'react';
import Modal from './modal.jsx';
import { api, dateTime } from './api.mjs';
export default function AboutDialog({ onClose }) {
  const [info, setInfo] = useState(null),
    [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api('about', { signal: controller.signal })
      .then(setInfo)
      .catch((error) => {
        if (error.name !== 'AbortError') setError(error.message);
      });
    return () => controller.abort();
  }, []);
  return (
    <Modal
      title="O aplikaci"
      description="Provozní deník serverovny · Webová verze"
      onClose={onClose}
    >
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!info && !error && <p role="status">Načítám informace…</p>}
      {info && (
        <dl className="about-values">
          <div>
            <dt>Autor</dt>
            <dd>
              <a href="https://mp00077.github.io" target="_blank" rel="noreferrer">
                {info.author}
              </a>
            </dd>
          </div>
          <div>
            <dt>Datum sestavení</dt>
            <dd>{info.builtAt ? dateTime(info.builtAt) : 'Nesestaveno · Vývojové spuštění'}</dd>
          </div>
          <div>
            <dt>Git tag</dt>
            <dd>{info.gitTag || 'Není dostupný'}</dd>
          </div>
          <div>
            <dt>Git commit</dt>
            <dd title={info.gitCommit || ''}>
              <code>{info.gitCommit?.slice(0, 7) || 'Není dostupný'}</code>
            </dd>
          </div>
          <div>
            <dt>Node.js</dt>
            <dd>{info.nodeVersion}</dd>
          </div>
        </dl>
      )}
      <p className="muted small">Časy se zobrazují v časovém pásmu Europe/Prague.</p>
      <footer className="modal-actions">
        <button onClick={onClose}>Zavřít</button>
      </footer>
    </Modal>
  );
}
