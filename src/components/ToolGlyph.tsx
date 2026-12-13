import type { Tool } from './DrillBoard.tsx';

/** The little picture on a drawing tool. */
export function ToolGlyph({ tool, accent }: { tool: Tool; accent: string }) {
  const head = <path d="M30 10 L24 6.2 L24 13.8 Z" fill="currentColor" />;
  const circ = (fill: string, label: string, ink: string, stroke = fill) => (
    <>
      <circle cx="16" cy="10" r="7.5" fill={fill} stroke={stroke} strokeWidth="1.6" />
      <text x="16" y="13.4" textAnchor="middle" fontSize="9.5" fontWeight="700" fill={ink}>{label}</text>
    </>
  );
  let g;
  switch (tool) {
    case 'select': g = <path d="M12 2 L12 17 L15.5 13.5 L18.3 18.6 L20.3 17.6 L17.6 12.6 L22.5 12.6 Z" fill="currentColor" />; break;
    case 'erase': g = <path d="M9 17h14M10.5 13.5l7-7 5 5-5.5 5.5h-4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />; break;
    case 'player': g = circ(accent, '1', '#fff'); break;
    case 'opponent': g = circ('#fff', 'X', '#B01E31', '#D7263D'); break;
    case 'goalie': g = circ('#1D2433', 'G', '#fff'); break;
    case 'coach': g = circ('#F28C28', 'C', '#1D2433'); break;
    case 'puck': g = <ellipse cx="16" cy="10" rx="5.5" ry="3" fill="currentColor" />; break;
    case 'pucks': g = <g fill="currentColor"><circle cx="13" cy="8" r="2.6" /><circle cx="19" cy="8" r="2.6" /><circle cx="16" cy="13" r="2.6" /></g>; break;
    case 'cone': g = <path d="M16 3 L22 17 L10 17 Z" fill="#F28C28" />; break;
    case 'net': g = <path d="M11 4 H21 V16 H11" fill="none" stroke="currentColor" strokeWidth="1.8" />; break;
    case 'tire': g = <circle cx="16" cy="10" r="5.5" fill="none" stroke="currentColor" strokeWidth="2.6" />; break;
    case 'skate': g = <><path d="M3 10 H25" stroke="currentColor" strokeWidth="1.8" />{head}</>; break;
    case 'carry': g = <><path d="M3 10 Q5.5 5.5 8 10 T13 10 T18 10 T23 10 L25 10" fill="none" stroke="currentColor" strokeWidth="1.8" />{head}</>; break;
    case 'backward': g = <><path d="M3 10 H25 M8 6 V14 M14 6 V14 M20 6 V14" stroke="currentColor" strokeWidth="1.8" />{head}</>; break;
    case 'pass': g = <><path d="M3 10 H25" stroke="currentColor" strokeWidth="1.8" strokeDasharray="3 2.6" />{head}</>; break;
    case 'shot': g = <><path d="M3 7.6 H25 M3 12.4 H25" stroke="currentColor" strokeWidth="1.6" />{head}</>; break;
  }
  return <svg width="32" height="20" viewBox="0 0 32 20" aria-hidden="true">{g}</svg>;
}
