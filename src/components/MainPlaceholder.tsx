import { LayoutDashboard } from 'lucide-react';

export function MainPlaceholder() {
  return (
    <section className="main-content">
      <div className="card placeholder-card">
        <div className="placeholder-icon">
          <LayoutDashboard size={28} />
        </div>
        <h2>Main Content Placeholder</h2>
        <p>
          You are authenticated and have the required Discord role. Tracker
          features and content will go here.
        </p>
      </div>
    </section>
  );
}
