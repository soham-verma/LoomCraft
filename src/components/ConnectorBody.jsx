import React from 'react'

/** Housing colours per family, tuned to read on the dark canvas. */
const PLASTIC = {
  jst: { fill: '#d8d0bf', stroke: '#9c927d', detail: '#b4aa94' },
  molex: { fill: '#2c2735', stroke: '#5b5370', detail: '#403a4d' },
  servo: { fill: '#2c2735', stroke: '#5b5370', detail: '#403a4d' },
  header: { fill: '#26222f', stroke: '#4f4862', detail: '#3a3448' },
  idc: { fill: '#2c2735', stroke: '#5b5370', detail: '#1b1724' },
  terminal: { fill: '#1f7a4d', stroke: '#145536', detail: '#2a9963' },
  xt: { fill: '#e2b322', stroke: '#9c7a12', detail: '#c99c16' },
}

function Hex({ cx, cy, r, fill, stroke }) {
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i
    return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`
  }).join(' ')
  return <polygon points={pts} fill={fill} stroke={stroke} strokeWidth="1.2" />
}

function cavityPath(c) {
  const { x, y, w, h, chamfer } = c
  const k = Math.min(w, h) * 0.3
  if (chamfer === 'top') return `M ${x + k} ${y} L ${x + w - k} ${y} L ${x + w} ${y + k} L ${x + w} ${y + h} L ${x} ${y + h} L ${x} ${y + k} Z`
  if (chamfer === 'bottom') return `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h - k} L ${x + w - k} ${y + h} L ${x + k} ${y + h} L ${x} ${y + h - k} Z`
  return null
}

/** Realistic connector body, drawn in the same absolute space as the pins. */
export function ConnectorBody({ body, fill }) {
  if (!body) return null
  const p = PLASTIC[body.style]

  if (body.style === 'dsub') {
    const { flange, screws, hexR } = body
    return (
      <g className="connector-body connector-body-dsub">
        <rect x={flange.x} y={flange.y} width={flange.w} height={flange.h} rx="6" fill={fill('shell')} stroke="var(--border)" strokeWidth="1.5" />
        {screws.map((sc, i) => (
          <g key={i}>
            <Hex cx={sc.cx} cy={sc.cy} r={hexR} fill="#8d879c" stroke="#5a546a" />
            <circle cx={sc.cx} cy={sc.cy} r={hexR * 0.62} fill="#6e6880" stroke="#4a445a" strokeWidth="1" />
            <circle cx={sc.cx} cy={sc.cy} r={hexR * 0.34} fill="#1a1524" />
          </g>
        ))}
        <path d={body.outer} fill="#7f7891" stroke="#a49dba" strokeWidth="1.5" />
        <path d={body.inner} fill={fill('socket')} stroke="rgba(0,0,0,0.5)" strokeWidth="1" />
      </g>
    )
  }

  if (body.style === 'circular' || body.style === 'round3') {
    const { cx, cy } = body
    return (
      <g className={`connector-body connector-body-${body.style}`}>
        <path d={body.knurl} fill={fill('barrel')} stroke="#4a4e56" strokeWidth="0.8" strokeLinejoin="round" />
        <circle cx={cx} cy={cy} r={body.collarR} fill={fill('barrel')} stroke="#5a5e66" strokeWidth="1.2" />
        <circle cx={cx} cy={cy} r={body.collarR - 1.5} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="0.8" />
        <path d={body.insert} fill="#1d1a24" stroke="#0e0c13" strokeWidth="1.2" />
        {body.dot && <circle cx={body.dot.cx} cy={body.dot.cy} r={body.dot.r} fill="#e0332f" stroke="#7a1414" strokeWidth="0.6" />}
      </g>
    )
  }

  if (body.style === 'barrel') {
    const { cx, cy } = body
    return (
      <g className="connector-body connector-body-barrel">
        <circle cx={cx} cy={cy} r={body.plasticR} fill="#2c2735" stroke="#5b5370" strokeWidth="1.5" />
        <circle cx={cx} cy={cy} r={body.plasticR - 4} fill="none" stroke="#403a4d" strokeWidth="1" />
        <circle cx={cx} cy={cy} r={body.sleeveR} fill={fill('barrel')} stroke="#5a5e66" strokeWidth="1.2" />
        <circle cx={cx} cy={cy} r={body.sleeveInR} fill="#14111b" stroke="#0e0c13" strokeWidth="1" />
        <circle cx={cx} cy={cy} r={body.boreR} fill="#0a0812" stroke="#c9a94a" strokeWidth="2.2" />
      </g>
    )
  }

  if (body.style === 'trs') {
    const { handle: hd, collar: cl, cable: cb } = body
    return (
      <g className="connector-body connector-body-trs">
        <rect x={cb.x} y={cb.y} width={cb.w} height={cb.h} fill="#1b1724" stroke="#3a3448" strokeWidth="0.8" />
        <path d={body.relief} fill="#2c2735" stroke="#5b5370" strokeWidth="1.2" strokeLinejoin="round" />
        <rect x={hd.x} y={hd.y} width={hd.w} height={hd.h} rx="5" fill="#2c2735" stroke="#5b5370" strokeWidth="1.5" />
        {body.grips.map((x, i) => (
          <line key={i} x1={x} y1={hd.y + 5} x2={x} y2={hd.y + hd.h - 5} stroke="#403a4d" strokeWidth="2" strokeLinecap="round" />
        ))}
        <rect x={cl.x} y={cl.y} width={cl.w} height={cl.h} rx="1" fill={fill('barrel')} stroke="#5a5e66" strokeWidth="1" />
        <path d={body.shaft} fill={fill('barrel')} stroke="#5a5e66" strokeWidth="1.2" />
        {body.bands.map((b, i) => (
          <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} fill="#14111b" />
        ))}
      </g>
    )
  }

  if (body.style === 'xt') {
    return (
      <g className="connector-body connector-body-xt">
        <path d={body.outline} fill={p.fill} stroke={p.stroke} strokeWidth="1.5" />
        <path d={body.inset} fill="none" stroke={p.detail} strokeWidth="1" />
      </g>
    )
  }

  if (body.style === 'rj45' || body.style === 'usbA') {
    const h = body.housing
    return (
      <g className={`connector-body connector-body-${body.style}`}>
        <rect x={h.x} y={h.y} width={h.w} height={h.h} rx="3" fill={fill('barrel')} stroke="#5a5e66" strokeWidth="1.5" />
        {body.opening && <path d={body.opening} fill="#14111b" stroke="#2b2733" strokeWidth="1" />}
        {body.style === 'usbA' && (
          <>
            <rect x={h.x + 4} y={h.y + 4} width={h.w - 8} height={h.h - 8} rx="2" fill="#14111b" />
            {body.windows.map((w, i) => (
              <rect key={i} x={w.x} y={w.y} width={w.w} height={w.h} fill="#3a3e46" />
            ))}
            <rect x={body.tongue.x} y={body.tongue.y} width={body.tongue.w} height={body.tongue.h} rx="1.5" fill="#2c2735" stroke="#4f4862" strokeWidth="1" />
          </>
        )}
      </g>
    )
  }

  if (body.style === 'idc' || body.style === 'header') {
    const h = body.housing
    return (
      <g className={`connector-body connector-body-${body.style}`}>
        <rect x={h.x} y={h.y} width={h.w} height={h.h} rx="2" fill={p.fill} stroke={p.stroke} strokeWidth="1.5" />
        {body.well && <rect x={body.well.x} y={body.well.y} width={body.well.w} height={body.well.h} rx="1.5" fill={p.detail} />}
        {body.notch && <rect x={body.notch.x} y={body.notch.y - 0.5} width={body.notch.w} height={body.notch.h + 1.5} fill={p.detail} />}
        {body.dividers?.map((x, i) => (
          <line key={i} x1={x} y1={h.y + 2} x2={x} y2={h.y + h.h - 2} stroke={p.detail} strokeWidth="1" />
        ))}
        {body.posts?.map((q, i) => (
          <rect key={i} x={q.x} y={q.y} width={q.w} height={q.h} fill="#c9a94a" stroke="#7a6424" strokeWidth="0.8" />
        ))}
      </g>
    )
  }

  // Wire-to-board housings: JST, Molex Micro-Fit, servo, terminal block
  const h = body.housing
  return (
    <g className={`connector-body connector-body-${body.style}`}>
      {body.tab && <rect x={body.tab.x} y={body.tab.y} width={body.tab.w} height={body.tab.h + 1} rx="1.5" fill={p.fill} stroke={p.stroke} strokeWidth="1.2" />}
      {body.ears?.map((e, i) => (
        <rect key={i} x={e.x} y={e.y} width={e.w} height={e.h} rx="1" fill={p.fill} stroke={p.stroke} strokeWidth="1.2" />
      ))}
      {body.pegs?.map((g, i) => (
        <line key={i} x1={g.x} y1={g.y0} x2={g.x} y2={g.y1} stroke="#9b95ad" strokeWidth="2.5" strokeLinecap="round" />
      ))}
      {body.outline ? (
        <path d={body.outline} fill={p.fill} stroke={p.stroke} strokeWidth="1.5" />
      ) : (
        <rect x={h.x} y={h.y} width={h.w} height={h.h} rx="2" fill={p.fill} stroke={p.stroke} strokeWidth="1.5" />
      )}
      {body.latch && <rect x={body.latch.x} y={body.latch.y} width={body.latch.w} height={body.latch.h} rx="1" fill={p.detail} stroke={p.stroke} strokeWidth="0.8" />}
      {body.windows?.map((w, i) => (
        <rect key={i} x={w.x} y={w.y} width={w.w} height={w.h} fill={p.detail} stroke={p.stroke} strokeWidth="0.8" />
      ))}
      {body.screws?.map((sc, i) => (
        <g key={i}>
          <circle cx={sc.cx} cy={sc.cy} r={sc.r} fill="#b9bcc4" stroke="#6b6f78" strokeWidth="1" />
          <line x1={sc.cx - sc.r * 0.7} y1={sc.cy - sc.r * 0.7} x2={sc.cx + sc.r * 0.7} y2={sc.cy + sc.r * 0.7} stroke="#4a4e56" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      ))}
      {body.cavities?.map((c, i) => {
        const d = cavityPath(c)
        return d ? (
          <path key={i} d={d} fill={fill('socket')} stroke={p.stroke} strokeWidth="0.8" />
        ) : (
          <g key={i}>
            <rect x={c.x} y={c.y} width={c.w} height={c.h} rx="1.5" fill={fill('socket')} stroke={p.stroke} strokeWidth="0.8" />
            {c.slot && <rect x={c.x + c.w * 0.3} y={c.y + 1.5} width={c.w * 0.4} height={2.5} fill={p.detail} />}
          </g>
        )
      })}
    </g>
  )
}
