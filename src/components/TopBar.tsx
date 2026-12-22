export type NavSection = 'live' | 'upcoming' | 'completed';

interface TopBarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onOpenNewMatch: () => void;
  onOpenScorer: () => void;
}

export function TopBar({
  activeSection,
  onSelectSection,
  onOpenNewMatch,
  onOpenScorer,
}: TopBarProps) {
  const navBtn = (section: NavSection, label: string) => {
    const active = activeSection === section;
    return (
      <button
        type="button"
        onClick={() => onSelectSection(section)}
        className={`whitespace-nowrap shrink-0 text-sm font-medium transition-colors pb-0.5 cursor-pointer ${
          active
            ? 'text-[#0E1A15] border-b-2 border-[#0B6E4F]'
            : 'text-[#526059] hover:text-[#0E1A15] border-b-2 border-transparent'
        }`}
      >
        {label}
      </button>
    );
  };

  return (
    <header className="sticky top-0 z-30 bg-[#FFFFFF]/95 backdrop-blur-sm border-b border-[#E2E6E3]">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        <button
          type="button"
          onClick={() => onSelectSection('live')}
          className="text-lg font-extrabold tracking-tight text-[#0E1A15] whitespace-nowrap shrink-0 cursor-pointer"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Krikbuzz Live
        </button>

        <nav aria-label="Match sections" className="hidden md:flex items-center gap-7">
          {navBtn('live', 'Live')}
          {navBtn('upcoming', 'Upcoming')}
          {navBtn('completed', 'Results')}
          <button
            type="button"
            onClick={onOpenNewMatch}
            className="whitespace-nowrap shrink-0 text-sm font-medium text-[#526059] hover:text-[#0E1A15] border-b-2 border-transparent pb-0.5 transition-colors cursor-pointer"
          >
            New Match
          </button>
        </nav>

        <button
          type="button"
          onClick={onOpenScorer}
          className="whitespace-nowrap shrink-0 px-4 py-2 rounded-lg bg-[#0B6E4F] hover:bg-[#08573E] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
        >
          Scorer Console
        </button>
      </div>
    </header>
  );
}
