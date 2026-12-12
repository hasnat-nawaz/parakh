import { Download } from 'lucide-react';
import { Link } from 'react-router-dom';
import { btnLime } from '../components/brand';

export function DownloadProbe() {
  return (
    <div className="mx-auto max-w-xl px-5 py-20 text-center sm:py-28">
      <h1 className="wd text-5xl sm:text-6xl">Download Probe</h1>
      <a href="/downloads/ParakhProbe.zip" download className={`${btnLime} mt-8`}>
        <Download size={18} aria-hidden="true" /> Download for Windows (.zip)
      </a>
      <p className="mt-5 text-muted">
        Extract the ZIP, then double-click <strong>run.bat</strong>.
      </p>
      <p className="mt-2 text-sm text-muted">
        Upload the <strong>parakh-report.json</strong> it creates from the{' '}
        <Link to="/admin" className="font-semibold text-fir underline underline-offset-4">shop dashboard</Link>.
      </p>
    </div>
  );
}
