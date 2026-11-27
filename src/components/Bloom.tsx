// Product illustration drawn inline (no stock photos). `hue` picks the petal colour.
export function Bloom({ hue, className = "" }: { hue: number; className?: string }) {
  const petal = `hsl(${hue} 70% 62%)`;
  const petal2 = `hsl(${hue} 75% 50%)`;
  return (
    <svg viewBox="0 0 200 200" role="img" aria-hidden="true" className={className} width="200" height="200">
      <rect width="200" height="200" fill={`hsl(${hue} 60% 94%)`} />
      <path d="M100 200v-70" stroke="#4f7a3a" strokeWidth="6" strokeLinecap="round" />
      <path d="M100 170c-24-4-34-20-34-30 20 2 32 12 34 30zM100 160c22-6 32-22 32-32-20 4-30 14-32 32z" fill="#6aa04e" />
      <g transform="translate(100 82)">
        {[0, 60, 120, 180, 240, 300].map((r) => (
          <ellipse key={r} cx="0" cy="-30" rx="17" ry="32" transform={`rotate(${r})`} fill={r % 120 === 0 ? petal : petal2} opacity=".9" />
        ))}
        <circle r="14" fill="#f6c453" />
      </g>
    </svg>
  );
}
