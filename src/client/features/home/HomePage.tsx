import { Spinner } from '../../components/ui/Spinner';
import { useSiteConfig } from '../../hooks/useSiteConfig';
import { ContactSection } from '../contact/ContactSection';
import { RoomsSection } from '../rooms/RoomsSection';
import { useStaySearch } from '../rooms/useStaySearch';
import { ExperienceSection } from './ExperienceSection';
import { Hero } from './Hero';
import { SearchPanel } from './SearchPanel';

export function HomePage() {
  const config = useSiteConfig();
  const [search, setSearch] = useStaySearch();

  if (!config) {
    return (
      <div className="grid min-h-svh place-items-center bg-forest-900 text-brass-300">
        <Spinner label="Loading" className="size-8" />
      </div>
    );
  }

  return (
    <>
      <title>{`${config.hotel.name} | Book your stay online`}</title>
      <Hero hotel={config.hotel} />
      <div className="px-4 sm:px-6 lg:px-8">
        <SearchPanel search={search} onSearch={setSearch} />
      </div>
      <RoomsSection search={search} config={config} />
      <ExperienceSection hotel={config.hotel} />
      <ContactSection hotel={config.hotel} />
    </>
  );
}
