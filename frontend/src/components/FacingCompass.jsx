import React from 'react'

// Degrees clockwise from north for each entrance direction the post form offers
const ANGLES = { North: 0, 'North-East': 45, East: 90, 'South-East': 135, South: 180, 'South-West': 225, West: 270, 'North-West': 315 }
// Directions many buyers who follow Vastu look for first
export const VASTU_PREFERRED = ['East', 'North', 'North-East']
export const isKnownFacing = (facing) => Object.hasOwn(ANGLES, facing || '')

// A small compass with its needle on the direction the main entrance faces (S10)
const FacingCompass = ({ facing, size = 120 }) => {
  const angle = ANGLES[facing]
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={`Compass: the entrance faces ${facing}`} className="shrink-0">
      <circle cx="60" cy="60" r="54" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="2" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((tick) => (
        <line key={tick} x1="60" y1="10" x2="60" y2={tick % 90 === 0 ? 18 : 15} stroke="#94A3B8" strokeWidth={tick % 90 === 0 ? 2 : 1} transform={`rotate(${tick} 60 60)`} />
      ))}
      {[['N', 60, 31], ['E', 91, 64], ['S', 60, 97], ['W', 29, 64]].map(([letter, x, y]) => (
        <text key={letter} x={x} y={y} textAnchor="middle" fontSize="11" fontWeight="700" fill={letter === 'N' ? '#193C06' : '#64748B'}>{letter}</text>
      ))}
      <g transform={`rotate(${angle} 60 60)`}>
        <polygon points="60,20 66,60 54,60" fill="#1E88E5" />
        <polygon points="60,100 66,60 54,60" fill="#CBD5E1" />
      </g>
      <circle cx="60" cy="60" r="4" fill="#193C06" />
    </svg>
  )
}

export default FacingCompass
