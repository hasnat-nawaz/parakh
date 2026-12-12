import { Download } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { btnLime } from '../../components/brand';
import { downloadProbe } from '../../lib/api';
import { downloadDataUrl } from '../../lib/qr';

export function DownloadProbe() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function download() {
    setBusy(true);
    setError('');
    try {
      const url = URL.createObjectURL(await downloadProbe());
      try {
        downloadDataUrl(url, 'ParakhProbe.zip');
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download the probe. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl px-5 py-20 text-center sm:py-28">
      <h1 className="wd text-5xl sm:text-6xl">Download Probe</h1>
      <button type="button" onClick={download} disabled={busy} className={`${btnLime} mt-8 disabled:opacity-60`}>
        <Download size={18} aria-hidden="true" /> {busy ? 'Preparing download…' : 'Download for Windows (.zip)'}
      </button>
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      <p className="mt-5 text-muted">
        Extract the ZIP, open the <strong>ParakhProbe</strong> folder, then double-click <strong>run-probe.bat</strong>.
      </p>
      <p className="mt-2 text-sm text-muted">
        The probe uploads the report automatically. If it saves the report locally, upload <strong>parakh-report.json</strong> from the{' '}
        <Link to="/admin" className="font-semibold text-fir underline underline-offset-4">shop dashboard</Link>.
      </p>
    </div>
  );
}
