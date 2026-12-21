import { useMemo, useRef, useEffect, useState } from 'react';
import ForceGraph2D, { type ForceGraphMethods } from 'react-force-graph-2d';
import type { Lineup } from '../api/client';

import { PlayerFocus } from './PlayerFocus';
import { PlayerPopup } from './PlayerPopup';

type Props = {
  lineups: Lineup[];
  focusId: number | null;
  setFocusId: (id: number | null) => void;
};

type GraphNode = {
  id: number;
  player: Lineup['members'][number];
  pairs: number;
  totalMinutes: number;
};

type GraphLink = {
  memberIds: number[];
  source: number;
  target: number;
  netRating: number | null;
  minutes: number;
  groupName: string;
};

export function TeamNetwork({ lineups, focusId, setFocusId }: Props) {
  const [hover, setHover] = useState<{ node: GraphNode; x: number; y: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef<ForceGraphMethods<GraphNode, GraphLink> | undefined>(undefined);
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });

  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        setDimensions({
          width: containerRef.current.clientWidth,
          height: Math.min(600, Math.max(360, containerRef.current.clientWidth)),
        });
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const graphData = useMemo(() => {
    const nodeMap = new Map<number, GraphNode>();
    const links: GraphLink[] = [];

    for (const lineup of lineups) {
      const players = lineup.members;
      if (players.length !== 2) continue;
      const [a, b] = players;
      const minutes = lineup.minutes ?? 0;

      for (const player of [a, b]) {
        const existing = nodeMap.get(player.id);
        if (existing) {
          existing.totalMinutes += minutes;
          existing.pairs++;
        } else {
          nodeMap.set(player.id, { id: player.id, player, pairs: 1, totalMinutes: minutes });
        }
      }

      links.push({
        // ForceGraph replaces source and target with node objects during simulation.
        memberIds: [a.id, b.id],
        source: a.id,
        target: b.id,
        netRating: lineup.net_rating,
        minutes,
        groupName: lineup.group_name,
      });
    }

    return {
      nodes: Array.from(nodeMap.values()),
      links,
    };
  }, [lineups]);

  // Fit once after layout and on resize, without resetting manual zoom on selection.
  const settled = useRef(false);
  useEffect(() => {
    if (!settled.current) return;
    const frame = requestAnimationFrame(() => graphRef.current?.zoomToFit(0, 46));
    return () => cancelAnimationFrame(frame);
  }, [dimensions.width]);

  const players = useMemo(() => graphData.nodes.map(n => n.player)
    .sort((a, b) => a.full_name.localeCompare(b.full_name)), [graphData]);
  const focused = players.find(player => player.id === focusId);
  const pairs = lineups.filter(pair => pair.members.some(member => member.id === focused?.id));
  const connected = new Set(pairs.flatMap(pair => pair.members.map(member => member.id)));
  const isDimmed = (link: GraphLink) => focused && !link.memberIds.includes(focused.id);

  function selectPlayer(id: number | null) {
    setHover(null);
    setFocusId(id);
  }

  useEffect(() => {
    if (focusId == null) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setHover(null);
        setFocusId(null);
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [focusId, setFocusId]);

  const maxMinutes = Math.max(...graphData.nodes.map((n) => n.totalMinutes), 1);
  const maxEdgeMinutes = Math.max(...graphData.links.map((l) => l.minutes), 1);

  // Configure physics once the graph is mounted
  useEffect(() => {
    const g = graphRef.current;
    if (!g) return;
    // Spread nodes further apart by increasing repulsion
    g.d3Force('charge')?.strength(-400);
    // Make edges longer
    g.d3Force('link')?.distance(120);
  }, []);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 border-b border-zinc-800 px-4 py-3 text-sm">
        <select aria-label="Focus on a player" value={focused?.id ?? ''}
          onChange={event => selectPlayer(Number(event.target.value) || null)}
          className="max-w-full cursor-pointer rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 focus-visible:outline-sky-400">
          <option value="">All players</option>
          {players.map(player => <option key={player.id} value={player.id}>{player.full_name}</option>)}
        </select>
        {focused ? (
          <button onClick={() => selectPlayer(null)} className="cursor-pointer text-sky-300 hover:underline">
            Clear focus
          </button>
        ) : <span className="text-xs text-zinc-400">Select a player here or click a circle to explore their pairs.</span>}
      </div>
      <div ref={containerRef} className="relative w-full" onPointerLeave={() => setHover(null)}>
        <ForceGraph2D<GraphNode, GraphLink>
          ref={graphRef}
          graphData={graphData}
          width={dimensions.width}
          height={dimensions.height}
          backgroundColor="#15191f"
          onEngineStop={() => {
            if (!settled.current) {
              settled.current = true;
              graphRef.current?.zoomToFit(0, 46);
            }
          }}
          nodeLabel={() => ''}
          onNodeClick={node => selectPlayer(node.id === focusId ? null : node.id)}
          onBackgroundClick={() => selectPlayer(null)}
          onNodeHover={node => {
            const graph = graphRef.current;
            if (!graph || node?.x == null || node.y == null) {
              setHover(null);
              return;
            }
            setHover({ node, ...graph.graph2ScreenCoords(node.x, node.y) });
          }}
          onZoom={() => setHover(null)}
          nodeRelSize={1}
          nodeColor={() => '#e4e4e7'}
          linkColor={(link) => isDimmed(link) ? 'rgba(161,161,170,0.12)' : (link.netRating == null || link.netRating === 0 ? '#a1a1aa' : link.netRating > 0 ? '#34d399' : '#f87171')}
          linkWidth={(link) => isDimmed(link) ? 0.6 : (focused ? 1.5 : 0.5) + (link.minutes / maxEdgeMinutes) * 3.5}
          linkLabel={(link) => isDimmed(link) ? '' :
            `${link.groupName}: ${link.netRating?.toFixed(1) ?? 'N/A'} net rating, ${Math.round(link.minutes)} min`
          }
          nodeCanvasObject={(node, ctx, globalScale) => {
            const label = dimensions.width < 500
              ? node.player.display_name.replace(/^.\. /, '')
              : node.player.display_name;
            const fontSize = 11 / globalScale;
            // Tighter range: 5px to 12px
            if (node.x == null || node.y == null) return;
            const radius = 5 + (node.totalMinutes / maxMinutes) * 7;

            const selected = node.id === focused?.id;
            ctx.save();
            if (focused && !connected.has(node.id)) ctx.globalAlpha = 0.25;
            if (selected) {
              ctx.beginPath();
              ctx.arc(node.x, node.y, radius + 4 / globalScale, 0, 2 * Math.PI);
              ctx.strokeStyle = '#7dd3fc';
              ctx.lineWidth = 2 / globalScale;
              ctx.stroke();
            }

            // Node circle
            ctx.beginPath();
            ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI);
            ctx.fillStyle = selected ? '#7dd3fc' : '#e4e4e7';
            ctx.fill();
            ctx.strokeStyle = '#3f3f46';
            ctx.lineWidth = 1.5 / globalScale;
            ctx.stroke();

            // Label background (helps with overlap readability)
            ctx.font = `500 ${fontSize}px 'Inter Variable', system-ui, sans-serif`;
            const textWidth = ctx.measureText(label).width;
            const padding = 3 / globalScale;
            const labelY = node.y + radius + 4 / globalScale;

            ctx.fillStyle = 'rgba(21, 25, 31, 0.85)';
            ctx.fillRect(
              node.x - textWidth / 2 - padding,
              labelY - padding,
              textWidth + padding * 2,
              fontSize + padding * 2
            );

            // Label text
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillStyle = '#f4f4f5';
            ctx.fillText(label, node.x, labelY);
            ctx.restore();
          }}
          nodePointerAreaPaint={(node, color, ctx) => {
            if (node.x == null || node.y == null) return;
            const radius = 5 + (node.totalMinutes / maxMinutes) * 7;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(node.x, node.y, Math.max(radius, 10 / (graphRef.current?.zoom() ?? 1)), 0, 2 * Math.PI);
            ctx.fill();
          }}
          warmupTicks={80}
          cooldownTicks={60}
        />
        {hover && (
          <div
            className="pointer-events-none absolute z-10 w-64 max-w-full"
            style={{
              left: Math.max(0, Math.min(hover.x - 128, dimensions.width - 256)),
              ...(hover.y > 150 ? { bottom: dimensions.height - hover.y + 30 } : { top: hover.y + 30 }),
            }}
          >
            <PlayerPopup player={hover.node.player} pairs={hover.node.pairs} />
          </div>
        )}
      </div>
      {focused && <PlayerFocus player={focused} pairs={pairs} onSelect={selectPlayer} />}
    </>
  );
}