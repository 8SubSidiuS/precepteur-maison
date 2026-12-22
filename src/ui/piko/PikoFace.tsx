export function PikoFace({ asleep, happy, blink }: { asleep?: boolean; happy?: boolean; blink?: string }) {
  return <g strokeLinecap="round" strokeLinejoin="round">
    {[-1, 1].map(side => <g key={side} transform={'scale(' + side + ' 1)'}>
      <path d="M47 4Q51 -37 76 -59C90 -69 99 -55 84 -34L71 -19Q107 -43 105 -21Q104 -11 80 -2Q109 -3 102 13Q98 25 61 24Z" fill="#ec6762" stroke="#923d45" strokeWidth="3" />
      <path d="M59 -13L81 -48M70 -6L93 -21M69 4L91 10" fill="none" stroke="#ffaba0" strokeWidth="5"/>
    </g>)}
    <path d="M-78 3C-78 -33 -48 -58 -4 -58C45 -58 77 -35 78 4Q82 52 0 52Q-82 52 -78 3Z" fill="#ffc360" stroke="#823f35" strokeWidth="3.5"/>
    <path d="M-74 -1Q-61 -53 -4 -55Q30 -56 53 -37Q5 -58 -42 -33Q-61 -24 -74 -1" fill="#ffe89c"/>
    <path d="M-73 17C-51 -15 43 -23 74 16Q68 50 0 50Q-62 49 -73 17" fill="#ffe8aa"/>
    <path d="M-10 -38l4 4 5 -5 5 5 5 -5" fill="none" stroke="#e9973a" strokeWidth="5"/>
    {[-1, 1].map(side => <g key={side} transform={'translate(' + 36 * side + ' 0)'}>
      <ellipse cx={side * 14} cy="18" rx="13" ry="7" fill="#ff9482"/>
      <path d={'M' + (side * 14 - 5) + ' 19l2 -3m4 3l2 -3'} stroke="#fff1ce" strokeWidth="2"/>
      {asleep || happy ? <path d={asleep ? 'M-10 3Q0 14 10 3' : 'M-10 4Q0 -11 10 4'} fill="none" stroke="#392839" strokeWidth="5"/> :
        <g className={blink}>
          <ellipse rx="11" ry="14" fill="#36283a"/><ellipse cy="7" rx="7" ry="4" fill="#81424a"/>
          <circle cx="-3" cy="-5" r="4.3" fill="white"/><circle cx="4" cy="1" r="1.9" fill="#ffecb3"/>
        </g>}
    </g>)}
    {happy ? <path d="M-12 14Q0 17 12 14Q2 40 -12 14" fill="#ed6965" stroke="#502a31" strokeWidth="3"/> :
      <path d="M-11 13Q-6 21 0 14Q6 21 11 13" fill="none" stroke="#482738" strokeWidth="3.5"/>}
  </g>;
}
