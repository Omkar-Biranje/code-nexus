function NetworkIllustration() {
  return (
    <div
      className="relative mx-auto aspect-square w-full max-w-[34rem]"
      aria-label="Illustration of students, ideas, technologies, and collaboration connected in a network"
      role="img"
    >
      <div className="absolute inset-0 rounded-[2rem] bg-gradient-to-br from-white via-[#F7F9FC] to-[#EEF2FF] shadow-inner shadow-[#4263EB]/5" />
      <svg
        viewBox="0 0 420 420"
        className="relative h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="nodeBlue" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#4263EB" />
            <stop offset="100%" stopColor="#6C63D9" />
          </linearGradient>
        </defs>

        <g stroke="#D7DEEA" strokeWidth="1.5">
          <line x1="210" y1="210" x2="90" y2="110" />
          <line x1="210" y1="210" x2="330" y2="95" />
          <line x1="210" y1="210" x2="345" y2="230" />
          <line x1="210" y1="210" x2="280" y2="330" />
          <line x1="210" y1="210" x2="120" y2="320" />
          <line x1="90" y1="110" x2="330" y2="95" />
          <line x1="330" y1="95" x2="345" y2="230" />
          <line x1="345" y1="230" x2="280" y2="330" />
          <line x1="280" y1="330" x2="120" y2="320" />
          <line x1="120" y1="320" x2="90" y2="110" />
          <line x1="90" y1="110" x2="150" y2="200" />
          <line x1="330" y1="95" x2="270" y2="170" />
          <line x1="345" y1="230" x2="260" y2="235" />
          <line x1="120" y1="320" x2="165" y2="255" />
          <line x1="280" y1="330" x2="235" y2="270" />
        </g>

        <g>
          <circle cx="210" cy="210" r="52" fill="url(#nodeBlue)" opacity="0.12" />
          <circle cx="210" cy="210" r="34" fill="#FFFFFF" stroke="#4263EB" strokeWidth="2" />
          <circle cx="210" cy="210" r="7" fill="#4263EB" />
          <text x="210" y="205" textAnchor="middle" fontSize="10" fontWeight="600" fill="#172033">
            COLLAB
          </text>
          <text x="210" y="219" textAnchor="middle" fontSize="9" fill="#65738B">
            hub
          </text>
        </g>

        <g>
          <circle cx="90" cy="110" r="24" fill="#FFFFFF" stroke="#4263EB" strokeWidth="1.5" />
          <text x="90" y="107" textAnchor="middle" fontSize="9" fontWeight="600" fill="#172033">Students</text>
          <text x="90" y="119" textAnchor="middle" fontSize="8" fill="#65738B">profiles</text>

          <circle cx="330" cy="95" r="24" fill="#FFFFFF" stroke="#6C63D9" strokeWidth="1.5" />
          <text x="330" y="92" textAnchor="middle" fontSize="9" fontWeight="600" fill="#172033">Ideas</text>
          <text x="330" y="104" textAnchor="middle" fontSize="8" fill="#65738B">concepts</text>

          <circle cx="345" cy="230" r="24" fill="#FFFFFF" stroke="#4263EB" strokeWidth="1.5" />
          <text x="345" y="227" textAnchor="middle" fontSize="9" fontWeight="600" fill="#172033">Teams</text>
          <text x="345" y="239" textAnchor="middle" fontSize="8" fill="#65738B">roles</text>

          <circle cx="280" cy="330" r="24" fill="#FFFFFF" stroke="#6C63D9" strokeWidth="1.5" />
          <text x="280" y="327" textAnchor="middle" fontSize="9" fontWeight="600" fill="#172033">Tech</text>
          <text x="280" y="339" textAnchor="middle" fontSize="8" fill="#65738B">skills</text>

          <circle cx="120" cy="320" r="24" fill="#FFFFFF" stroke="#4263EB" strokeWidth="1.5" />
          <text x="120" y="317" textAnchor="middle" fontSize="9" fontWeight="600" fill="#172033">Projects</text>
          <text x="120" y="329" textAnchor="middle" fontSize="8" fill="#65738B">builds</text>
        </g>

        <g fill="#4263EB">
          <circle cx="150" cy="200" r="5" opacity="0.9" />
          <circle cx="270" cy="170" r="5" fill="#6C63D9" opacity="0.9" />
          <circle cx="260" cy="235" r="5" opacity="0.9" />
          <circle cx="235" cy="270" r="5" fill="#6C63D9" opacity="0.9" />
          <circle cx="165" cy="255" r="5" opacity="0.9" />
        </g>
      </svg>

      <div className="pointer-events-none absolute left-4 top-4 rounded-full border border-[#E5EAF2] bg-white/90 px-3 py-1 text-xs font-medium text-[#65738B] shadow-sm">
        Students
      </div>
      <div className="pointer-events-none absolute right-4 top-8 rounded-full border border-[#E5EAF2] bg-white/90 px-3 py-1 text-xs font-medium text-[#65738B] shadow-sm">
        Ideas
      </div>
      <div className="pointer-events-none absolute bottom-10 right-6 rounded-full border border-[#E5EAF2] bg-white/90 px-3 py-1 text-xs font-medium text-[#65738B] shadow-sm">
        Technologies
      </div>
      <div className="pointer-events-none absolute bottom-6 left-6 rounded-full border border-[#E5EAF2] bg-white/90 px-3 py-1 text-xs font-medium text-[#65738B] shadow-sm">
        Collaboration
      </div>
    </div>
  )
}

export default NetworkIllustration