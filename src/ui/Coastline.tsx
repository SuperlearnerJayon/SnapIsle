// A shared horizon beyond the island. Deliberately deterministic for SSR.
function Shore({ flip = false }) {
  return (
    <svg aria-hidden="true" className={flip ? 'bank distant' : 'bank'} viewBox="0 0 400 230">
      <ellipse cx="123" cy="181" rx="251" ry="32" fill="var(--foam)" opacity=".57" />
      <path fill="var(--silt)" d="M0 91L277 102 354 139 326 176 248 198 43 201 0 193Z" />
      <path fill="var(--sand)" d="M0 84L272 95 354 139 309 168 145 183 0 172Z" />
      <path fill="var(--moss)" d="M0 90L246 87 303 118 271 150 165 169 0 158Z" />
      <path fill="var(--grass)" d="M0 72L217 76 302 116 166 148 0 131Z" />
      {[
        [12, 72, 0.7],
        [164, 90, 0.72],
        [88, 107, 1.15],
        [225, 111, 0.51],
        [4, 131, 0.94],
      ].map(([x, y, s]) => (
        <g transform={'translate(' + x + ' ' + y + ') scale(' + s + ')'} key={x}>
          <path d="M-8 1L43 -8 65 0 0 7Z" fill="#16333133" />
          <path d="M-5 -50H6V3H-5Z" fill="#674532" />
          <path d="M0 -101L-36 -44 -11 -20 30 -26 36 -58Z" fill="var(--pine)" />
          <path d="M0 -101L-36 -44 -9 -49 36 -58Z" fill="var(--grass)" />
          <path d="M0 -101L-9 -49 -11 -20 -36 -44Z" fill="var(--moss)" />
        </g>
      ))}
      <g transform="translate(120 47)">
        <path fill="var(--sand)" d="M0 35V7L21 -11 40 7V35Z" />
        <path fill="#956347" d="M40 7L71 2V30L40 35Z" />
        <path fill="#b85535" d="M-6 11L21 -15 55 -18 79 5 39 12 20 -5 1 14Z" />
        <path fill="#e77e49" d="M21 -15L55 -18 79 5 40 11Z" />
        <path fill="#ffda80" d="M14 10H25V22H14ZM47 11H55V21H47ZM60 9H67V19H60Z" />
      </g>
    </svg>
  );
}
export function Coastline() {
  return (
    <div className="coastscape" aria-hidden="true">
      <div className="skyOrb" />
      <div className="wisps" />
      <div className="lagoon">
        {Array.from({ length: 44 }, (_, i) => (
          <i
            key={i}
            style={{ left: ((i * 37) % 100) + '%', top: ((i * 61) % 98) + '%', width: 12 + ((i * 29) % 61) }}
          />
        ))}
      </div>
      <Shore />
      <Shore flip />
    </div>
  );
}
