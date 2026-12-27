import React, { useMemo } from 'react'

/**
 * The hero's backdrop: a neural network in the site's own purple and gold.
 *
 * Not an image and not a canvas - one inline SVG of nodes and connections, a
 * few KB of markup, no download and no per-frame JavaScript. The same network
 * is drawn three times at three scales; each copy is its own depth and moves
 * at its own rate against --hero-p, which useHeroScroll publishes. That is the
 * whole parallax: three CSS transforms.
 *
 * The pulse is CSS keyframes, so it only runs where motion is welcome; with
 * reduced motion the network is the same shape, held still.
 */

const W = 1200
const H = 800

// Seven columns of nodes, like the layers of a net. Positions are fixed so
// the shape is the same on every load and nothing is random.
const COLUMNS = [40, 220, 400, 580, 760, 940, 1120]
const COLUMN_Y = [
  [110, 250, 400, 560, 700],
  [80, 210, 350, 500, 640, 730],
  [140, 300, 450, 600, 720],
  [70, 200, 340, 480, 620, 740],
  [120, 270, 420, 570, 700],
  [90, 230, 380, 530, 670, 740],
  [160, 310, 460, 610, 720],
]

const GROUPS = []
const LAYERS = []
COLUMN_Y.forEach((ys, ci) => {
  const idx = []
  ys.forEach((y) => {
    idx.push(GROUPS.length)
    GROUPS.push([COLUMNS[ci], y])
  })
  LAYERS.push(idx)
})

// Each node links to the two nodes of the next column closest to it, which
// is what makes it read as layers of a net rather than a mesh.
const EDGES = []
for (let l = 0; l < LAYERS.length - 1; l += 1) {
  const a = LAYERS[l]
  const b = LAYERS[l + 1]
  a.forEach((from, i) => {
    const target = Math.round((i / Math.max(a.length - 1, 1)) * (b.length - 1))
    ;[target - 1, target].forEach((j) => {
      if (j >= 0 && j < b.length && (from + b[j]) % 5 !== 0) EDGES.push([from, b[j]])
    })
  })
}

const DEPTHS = [
  { id: 'far', opacity: 0.34, scale: 1.1, nodes: 'all', edges: true },
  { id: 'mid', opacity: 0.55, scale: 1, nodes: 'all', edges: true },
  { id: 'near', opacity: 0.9, scale: 0.88, nodes: 'some', edges: false },
]

export default function NeuralBackdrop() {
  const layers = useMemo(
    () =>
      DEPTHS.map((d) => ({
        ...d,
        edges: d.edges ? EDGES : [],
        points: GROUPS.map((p, i) => ({ x: p[0], y: p[1], i })).filter(
          (p) => d.nodes === 'all' || p.i % 3 === 0
        ),
      })),
    []
  )

  return (
    <div className="neural-wrap" aria-hidden="true">
      <svg
        className="neural"
        viewBox={'0 0 ' + W + ' ' + H}
        preserveAspectRatio="xMidYMid slice"
        focusable="false"
      >
        {layers.map((d) => (
          <g
            key={d.id}
            className={'neural-depth neural-' + d.id}
            style={{ '--depth-opacity': d.opacity, '--depth-scale': d.scale }}
          >
            {d.edges.map(([from, to]) => (
              <line
                key={d.id + '-e-' + from + '-' + to}
                x1={GROUPS[from][0]}
                y1={GROUPS[from][1]}
                x2={GROUPS[to][0]}
                y2={GROUPS[to][1]}
                className={'neural-edge' + ((from + to) % 7 === 0 ? ' is-live' : '')}
                style={{ '--i': (from + to) % 9 }}
              />
            ))}
            {d.points.map((p) => (
              <circle
                key={d.id + '-n-' + p.i}
                cx={p.x}
                cy={p.y}
                r={d.id === 'near' ? 5.5 : d.id === 'mid' ? 4 : 3}
                className={'neural-node' + (p.i % 5 === 0 ? ' is-gold' : '')}
                style={{ '--i': p.i % 7 }}
              />
            ))}
          </g>
        ))}
      </svg>
    </div>
  )
}
