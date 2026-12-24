import { LayoutDashboard } from 'lucide-react';

export function MainPlaceholder() {
  return (
    <section className="main-content">
      <div className="card placeholder-card">
        <div className="placeholder-icon">
          <LayoutDashboard size={28} />
        </div>
        <h2>Guild Hall Placeholder</h2>
        <p>
          You are authenticated and have the required Discord role. Endless Frontier 2
          tracker features and unit tools will live here.
        </p>
        <div className="faction-dots" aria-hidden="true">
          <span className="faction-dot faction-human" title="Human" />
          <span className="faction-dot faction-elf" title="Elf" />
          <span className="faction-dot faction-undead" title="Undead" />
          <span className="faction-dot faction-orc" title="Orc" />
        </div>
      </div>
    </section>
  );
}
