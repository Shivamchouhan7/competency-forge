import { Link } from 'react-router-dom';
import PageHeading from '../components/PageHeading';

export default function NotFound() {
  return (
    <section className="page-enter">
      <PageHeading eyebrow="404" title="Page not found" description="This route is not part of your learning workspace." />
      <Link to="/" className="inline-flex rounded-xl bg-brand px-4 py-3 text-sm font-bold text-white">
        Return to overview
      </Link>
    </section>
  );
}
