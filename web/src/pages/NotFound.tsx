import { Link } from 'react-router-dom';
import { btnLime } from '../components/brand';

export function NotFound() {
  return (
    <div className="flex flex-col items-center px-5 py-24 text-center">
      <p className="wn text-[6rem] text-ink/10">404</p>
      <h1 className="wd mt-2 text-[2.5rem]">Page not found</h1>
      <p className="mt-3 text-muted">This page does not exist, or it was moved.</p>
      <Link to="/shop" className={`${btnLime} mt-8`}>
        See all laptops
      </Link>
    </div>
  );
}
