import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <div className="py-24 text-center">
      <p className="text-5xl font-bold text-zinc-200">404</p>
      <p className="mt-2 text-zinc-600">Yeh page nahi mila. / Page not found.</p>
      <Link to="/" className="btn-secondary mt-6">
        See all laptops
      </Link>
    </div>
  );
}
