/** A lightweight view from the water before the signed-in Three scene is available. */
function Pines({ trees }: { trees: number[][] }) {
  return <>{trees.map(([x,y,size], i) => <use key={i} href="#port-pine"
    transform={`translate(${x} ${y}) scale(${size})`} />)}</>;
}

const cottages = [[307,248,1.06],[205,277,.6],[514,250,.63]];

// Windows share the same transforms but sit above the blue dusk filter.
function Cottages({ windows = false }: { windows?: boolean }) {
  return <>{cottages.map(([x,y,scale]) => (
    <g key={x} transform={`translate(${x} ${y}) scale(${scale})`}>
      {windows ? <path className="portWindows" fill="#ffcf64" d="M-44 -26l10 2v13l-10 -2zM-22 -22l10 2v13l-10 -2zM29 -25l9 -2v12l-9 2zM14 -41l8 -1v6l-8 1z"/> : <>
        <path fill="#603d38" d="M-27 -36v-31h9v31z"/>
        <path fill="#b17554" d="M-29 -67h13v5h-13z"/>
        <path fill="#ce9770" d="M-51 -39l48 8v40l-48 -9z"/>
        <path fill="#ffedc2" d="M-3 -31l22 -34 25 26v37l-47 11z"/>
        <path fill="#a44b34" d="M-62 -37l29 -38 52 7 -26 40z"/>
        <path fill="#e96d43" d="M-62 -40l28 -38 53 7 -26 39z"/>
        <path fill="#913c2d" d="M-7 -32L19 -71 51 -39l-7 3 -24 -25 -24 36z"/>
        <path d="M-5 -31L19 -69 49 -39" fill="none" stroke="#ffba73" strokeWidth="4"/>
        <path fill="#673d32" d="M11 5v-26l12 -2V3zM9 -38l10 -13 9 9v8l-19 3z"/>
      </>}
    </g>
  ))}</>;
}

function Beacon() {
  return <g transform="translate(467 197)">
    <path fill="url(#port-beam)" className="portBeam" d="M0 -146L-395 -203V-82z"/>
    <path fill="#724842" d="M-38 5l4 -14h68l4 14 -37 11z"/>
    <path fill="#fff3cf" d="M-32 0l12 -119h40L32 0 1 9z"/>
    <path fill="#e1593b" d="M-24 -85l24 6 24 -6 3 30 -27 7 -27 -7z"/>
    <path fill="#7f3936" opacity=".36" d="M-32 0l12 -119H0V9z"/>
    <path fill="#5c3833" d="M-9 6v-24a9 9 0 0 1 18 0V6zM8 -64v-12h6v12zM5 -94v-12h6v12z"/>
    <path fill="#263d3d" d="M-31 -130h62l-2 10 -29 8 -29 -8z"/>
    <path stroke="#273f40" strokeWidth="2" fill="none" d="M-29 -128v-12l29 4 29 -4v12M-15 -138v12m30 -12v12M0 -136v10"/>
    <path fill="#ffce5a" stroke="#623c30" strokeWidth="3" d="M-17 -159h34v30h-34z"/>
    <path fill="#fff7c7" d="M-9 -157H7v26H-9z"/>
    <path fill="#be4f31" d="M-26 -158l26 -19 26 19 -26 5z"/>
    <path fill="#ff9554" d="M0 -177l26 19 -26 5z"/>
    <path stroke="#633831" strokeWidth="3" d="M0 -174v-27"/>
    <path fill="#ee6745" d="M1 -200l24 6 -24 7z"/>
  </g>;
}

function Shore() {
  return <g>
    <path fill="#764938" d="M90 302l41 -53 77 -28 52 -43 101 12 59 -22 95 5 56 34 52 21 27 46 59 28 -48 29 -186 30 -145 -8 -111 -19z"/>
    <path fill="#ba7650" d="M117 284l40 -30 98 -14 -42 46 -15 39 -65 -14zM358 261l127 -9 5 94 -99 13 -36 -20zM519 201l109 38 14 63 -70 30 -31 -63z"/>
    <path fill="#e19960" d="M394 295l61 -26 8 72 -68 18zM562 261l13 -25 46 3 4 45 -31 13zM202 327l6 -47 61 -24 -15 73z"/>
    <path fill="#694532" d="M245 332l16 -46 89 2 5 51 -31 13zM470 354l-2 -73 58 -39 30 77z"/>
    <path fill="#e5b06b" d="M64 301l89 -28 66 38 122 22 79 -5 74 -24 94 -12 69 -20 82 29 -65 39 -220 39 -214 -18 -140 -33z"/>
    <path fill="#ffe0a0" d="M65 299l86 9 63 24 127 13 67 20 160 -35 119 -13 52 -16 -65 39 -220 39 -214 -18 -140 -33z"/>
    <path fill="#92704a" d="M118 294l36 -46 96 -26 61 22 56 -20 89 12 56 14 -34 48 -87 39 -161 -17z"/>
    <path fill="#6d9348" d="M104 286l49 -46 77 -24 24 -35 131 18 36 -31 94 5 56 34 52 21 -17 32 -96 17 -46 20 -82 20 -148 -12z"/>
    <path fill="#adc556" d="M101 280l43 -33 89 -32 68 -5 93 32 112 12 -33 23 -96 29 -141 -9z"/>
    <path fill="#c6d858" d="M378 229l22 -42 33 -22 85 6 56 38 -89 23z"/>
    <path fill="#82ac4f" d="M489 255l84 -46 55 18 -6 23 -64 14zM149 248l133 -33 6 40 -92 22z"/>
    <path fill="none" stroke="#ffdc8a" strokeWidth="10" d="M456 207l-39 13 26 28 -73 17 -41 36 -58 2 -21 44M370 265l-50 -11"/>
    <Pines trees={[[160,268,.84],[198,251,1.24],[229,236,1.62],[259,234,.97],[293,213,1.33],[327,211,.84],[362,231,1.14],[397,209,.7],[516,205,.77],[553,235,1.26],[581,244,.84],[603,245,.51]]}/>
    <Cottages/>
    <Beacon/>
    <Pines trees={[[114,288,.48],[146,288,1.05],[243,295,.68],[273,293,.46],[375,289,.7],[398,287,.58],[468,271,.69],[545,265,.47],[627,277,.65],[652,288,.38]]}/>
    <path fill="#796053" d="M114 309l27 -19 35 14 -3 23 -34 6 -21 -10zM516 323l13 -28 26 -10 28 10 8 27 -31 11zM604 318l12 -21 29 -6 21 28 -27 10zM323 343l17 -25 35 3 11 29 -42 3z"/>
    <path fill="#d49b74" d="M114 309l27 -19 35 14 -19 9zM516 323l13 -28 26 -10 28 10 -29 10zM604 318l12 -21 29 -6 -13 22zM323 343l17 -25 35 3 -31 12z"/>
    <path fill="#ad754f" stroke="#885034" strokeWidth="3" d="M242 335l29 9 -79 69 -48 -13z"/>
    <path stroke="#774937" strokeWidth="3" d="M225 348l31 9m-46 0 35 10m-50 0 37 12m-51 -2 39 12m-52 -3 39 14m-53 -5 40 11"/>
    <path stroke="#654339" strokeWidth="7" d="M151 387v25m43 -13v26m24 -82v21m35 -13v23"/>
  </g>;
}

export function WelcomeIsle() {
  return <div className="portLandscape" aria-hidden="true">
    <div className="portSky"/>
    <svg className="portHills" viewBox="0 0 1500 300" preserveAspectRatio="none">
      <path fill="currentColor" opacity=".2" d="M0 116l72 40 58 -21 152 87 57 -19 109 32 150 -95 68 20 118 -60 90 32 131 -105 127 67 109 -46 166 120 93 -30v164H0Z"/>
      <path fill="currentColor" opacity=".34" d="M0 177l137 68 152 17 117 -45 141 28 129 -34 82 25 152 -61 153 27 135 -53 117 34 103 -64 82 12v170H0Z"/>
      <path fill="currentColor" opacity=".45" d="M0 224l88 34 261 28 279 -23 58 -19 43 16 227 -41 227 27 221 -43 96 -45v143H0Z"/>
    </svg>
    <div className="portSea"/>
    <svg className="portIsland" viewBox="0 0 800 480">
      <defs>
        <filter id="port-dusk" colorInterpolationFilters="sRGB">
          <feColorMatrix values=".51 0 .04 0 .03   0 .53 .05 0 .035   .08 .08 .63 0 .13   0 0 0 1 0"/>
        </filter>
        <radialGradient id="port-light">
          <stop stopColor="#fffdea"/><stop offset=".18" stopColor="#ffdf77" stopOpacity=".9"/>
          <stop offset="1" stopColor="#ffae4e" stopOpacity="0"/>
        </radialGradient>
        <linearGradient id="port-beam">
          <stop stopColor="#fff4bd" stopOpacity="0"/><stop offset="1" stopColor="#fff7ba" stopOpacity=".65"/>
        </linearGradient>
        <g id="port-pine">
          <path fill="#704739" d="M-3 -30h6V1h-6z"/>
          <path fill="#204e41" d="M0 -20l-29 -8 15 -26 -8 -3 14 -22 -7 -3 15 -31 16 32 -8 3 16 22 -9 2 15 25z"/>
          <path fill="#43905d" d="M0 -20v-93l16 32 -8 3 16 22 -9 2 15 25z"/>
          <path fill="#72b354" d="M0 -113l16 32 -16 4zM0 -77l24 21 -24 7zM0 -49l30 20 -30 9z"/>
        </g>
      </defs>
      <circle className="portSun" cx="635" cy="88" r="54"/>
      <g className="portClouds" fill="currentColor">
        <path d="M-80 106l65 -13 36 -24 41 2 21 11 50 6 36 18zM550 121l38 -13 36 2 48 -20 57 2 29 19 58 10z"/>
        <path d="M2 141l98 -8 24 8zM594 143l86 -4 63 4zM759 73l46 -14 39 1 31 13z"/>
      </g>
      <path className="portBirds" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" d="M173 79q13 -2 20 7 6 -13 19 -16m9 -28q11 0 15 6 4 -7 13 -9M94 132q8 1 14 6 3 -9 12 -13"/>
      <path fill="var(--portFoam)" opacity=".55" d="M18 308l89 -38 417 -23 132 14 119 42 -101 52 -234 41 -232 -15 -162 -42z"/>
      <path fill="#104955" opacity=".46" d="M39 312l122 -44 417 12 169 23 -75 41 -234 42 -246 -15z"/>
      <g className="portVillage"><Shore/></g>
      <Cottages windows/>
      <circle className="portGlow" cx="467" cy="53" r="63" fill="url(#port-light)"/>
      <g fill="none" stroke="var(--portFoam)" strokeLinecap="round">
        <path strokeWidth="3" d="M49 329l165 36m17 2 77 7m68 6 65 6 187 -33m12 -2 38 -8 63 -33"/>
        <path strokeWidth="2" d="M324 400h68m-31 7h81m83 -16h48m8 -2h23M50 356h37m-57 13h75m13 1h17m528 4h52m47 -22h31"/>
      </g>
      <g className="portBoat">
        <path d="M685 408h99l-44 7z" fill="#225560" opacity=".55"/>
        <path fill="#a54434" d="M694 396l74 1 -11 10h-54z"/>
        <path fill="#fff7d6" d="M730 336v56h-34zM735 347l27 45h-27z"/>
        <path fill="#ffa855" d="M730 337l-13 55h13zM735 336l18 4 -18 4z"/>
      </g>
    </svg>
  </div>;
}
