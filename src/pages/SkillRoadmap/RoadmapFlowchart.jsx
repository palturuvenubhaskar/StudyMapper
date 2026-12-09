import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minus, Plus, RotateCcw, Sparkles } from 'lucide-react';
import { NODE_TYPES } from './data/roadmapMeta';
import { openAICoach } from '../../components/AIAssistant/coachBridge';

// Compute an orthogonal path between two nodes
function computePath(fromNode, toNode) {
  const fromW = fromNode.w || 120;
  const fromH = fromNode.h || 44;
  const toW = toNode.w || 120;
  const toH = toNode.h || 44;

  const fromCx = fromNode.x + fromW / 2;
  const fromCy = fromNode.y + fromH / 2;
  const fromBottom = fromNode.y + fromH;
  const fromRight = fromNode.x + fromW;

  const toCx = toNode.x + toW / 2;
  const toCy = toNode.y + toH / 2;
  const toTop = toNode.y;
  const toLeft = toNode.x;

  const dy = toCy - fromCy;
  const dx = toCx - fromCx;

  if (Math.abs(dy) > 20 && dy > 0) {
    const midY = fromBottom + (toTop - fromBottom) / 2;
    return `M${fromCx},${fromBottom} L${fromCx},${midY} L${toCx},${midY} L${toCx},${toTop}`;
  }

  if (Math.abs(dy) <= 20 && dx > 0) {
    return `M${fromRight},${fromCy} L${toLeft},${toCy}`;
  }

  if (Math.abs(dy) <= 20 && dx < 0) {
    return `M${fromNode.x},${fromCy} L${fromRight},${toCy}`;
  }

  return `M${fromCx},${fromBottom} L${fromCx},${toCy} L${toLeft},${toCy}`;
}

export default function RoadmapFlowchart({
  roadmap,
  nodeProgress,
  selectedNodeId,
  onNodeClick,
  onLinkClick,
}) {
  const containerRef = useRef(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [hoveredNode, setHoveredNode] = useState(null);

  const { nodes = [], connections = [] } = roadmap;

  const bounds = useMemo(() => {
    if (nodes.length === 0) {
      return { minX: 0, minY: 0, width: 960, height: 640 };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = 0;
    let maxY = 0;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + (n.w || 120));
      maxY = Math.max(maxY, n.y + (n.h || 44));
    }
    return {
      minX: Math.max(0, minX - 40),
      minY: Math.max(0, minY - 24),
      width: Math.max(960, maxX + 80),
      height: Math.max(600, maxY + 120),
    };
  }, [nodes]);

  const nodeMap = useMemo(() => {
    const map = {};
    for (const n of nodes) map[n.id] = n;
    return map;
  }, [nodes]);

  const fitToView = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) {
      setTransform({ x: 0, y: 0, scale: 1 });
      return;
    }
    const contentWidth = bounds.width - bounds.minX;
    const rawScale = (rect.width - 48) / Math.max(contentWidth, 1);
    const scale = Math.min(1, Math.max(0.55, Math.round(rawScale * 100) / 100));
    const offsetX = Math.max(16, (rect.width - contentWidth * scale) / 2 - bounds.minX * scale);
    setTransform({ x: offsetX, y: 12, scale });
  }, [bounds]);

  useEffect(() => {
    fitToView();
  }, [roadmap.id, fitToView]);

  const handlePointerDown = useCallback(
    (event) => {
      if (event.target.closest('.fc-node, .fc-zoom-controls, .fc-floating-tutor, .fc-embedded-legend')) {
        return;
      }
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setIsPanning(true);
      setPanStart({ x: event.clientX - transform.x, y: event.clientY - transform.y });
    },
    [transform],
  );

  const handlePointerMove = useCallback(
    (event) => {
      if (!isPanning) return;
      setTransform((prev) => ({
        ...prev,
        x: event.clientX - panStart.x,
        y: event.clientY - panStart.y,
      }));
    },
    [isPanning, panStart],
  );

  const handlePointerUp = useCallback((event) => {
    setIsPanning(false);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, []);

  const zoomBy = useCallback((delta) => {
    setTransform((prev) => {
      const scale = Math.min(2, Math.max(0.45, Math.round((prev.scale + delta) * 100) / 100));
      if (scale === prev.scale) return prev;
      const rect = containerRef.current?.getBoundingClientRect();
      const cx = rect ? rect.width / 2 : 0;
      const cy = rect ? rect.height / 2 : 0;
      const ratio = scale / prev.scale;
      return {
        scale,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  }, []);

  const handleWheel = useCallback((event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoomBy(event.deltaY < 0 ? 0.12 : -0.12);
  }, [zoomBy]);

  const resetView = useCallback(() => {
    setTransform({ x: 0, y: 0, scale: 1 });
  }, []);

  const getNodeStatus = (nodeId) => nodeProgress?.[nodeId] || 'pending';

  const renderNode = (node) => {
    const status = getNodeStatus(node.id);
    const isDone = status === 'done';
    const isInProgress = status === 'in-progress';
    const isHovered = hoveredNode === node.id;
    const isSelected = selectedNodeId === node.id;
    const isClickable =
      node.type === NODE_TYPES.TOPIC
      || node.type === NODE_TYPES.CHECKPOINT
      || node.type === NODE_TYPES.SUBTOPIC;

    const w = node.w || 120;
    const h = node.h || 44;
    const rx = node.type === NODE_TYPES.CHECKPOINT ? Math.min(22, h / 2) : 10;

    if (node.type === NODE_TYPES.SECTION) {
      return (
        <g key={node.id} className="fc-node fc-section">
          <text
            x={node.x}
            y={node.y + 24}
            className="fc-section-text"
          >
            {node.label}
          </text>
          <line
            x1={node.x + 8}
            y1={node.y + 34}
            x2={node.x + 8}
            y2={node.y + h + 30}
            className="fc-section-line"
          />
        </g>
      );
    }

    if (node.type === 'label') {
      return (
        <g key={node.id} className="fc-node fc-label">
          <foreignObject x={node.x} y={node.y} width={w} height={h} style={{ pointerEvents: 'none', overflow: 'visible' }}>
            <div className="fc-label-text">{node.label}</div>
          </foreignObject>
        </g>
      );
    }

    if (node.type === NODE_TYPES.ANNOTATION) {
      if (node.id === 'continue') {
        return (
          <g key={node.id} className="fc-node fc-annotation">
            <rect
              x={node.x}
              y={node.y}
              width={w}
              height={h}
              rx={12}
              className="fc-annotation-box"
            />
            <text
              x={node.x + w / 2}
              y={node.y + 24}
              textAnchor="middle"
              className="fc-annotation-title"
            >
              Continue learning with related roadmaps
            </text>
            {roadmap.relatedTracks?.map((track, idx) => (
              <g
                key={track}
                onClick={(event) => {
                  event.stopPropagation();
                  onLinkClick?.(track);
                }}
                style={{ cursor: 'pointer' }}
              >
                <rect
                  x={node.x + 40 + idx * 100}
                  y={node.y + 48}
                  width={90}
                  height={32}
                  rx={16}
                  className="fc-related-btn"
                />
                <text
                  x={node.x + 85 + idx * 100}
                  y={node.y + 68}
                  textAnchor="middle"
                  className="fc-related-btn-text"
                  style={{ pointerEvents: 'none' }}
                >
                  {track.charAt(0).toUpperCase() + track.slice(1).replace(/-/g, ' ')}
                </text>
              </g>
            ))}
          </g>
        );
      }

      return (
        <g key={node.id} className="fc-node fc-annotation">
          <rect
            x={node.x}
            y={node.y}
            width={w}
            height={h}
            rx={12}
            className="fc-annotation-box"
          />
          <foreignObject x={node.x} y={node.y} width={w} height={h} style={{ pointerEvents: 'none' }}>
            <div className="fc-annotation-body">{node.label}</div>
          </foreignObject>
        </g>
      );
    }

    const typeClass =
      node.type === NODE_TYPES.CHECKPOINT
        ? 'fc-type-checkpoint'
        : node.type === NODE_TYPES.SUBTOPIC
          ? 'fc-type-subtopic'
          : 'fc-type-topic';

    const stateClass = [
      typeClass,
      isDone ? 'is-done' : '',
      isInProgress ? 'is-in-progress' : '',
      isHovered ? 'is-hovered' : '',
      isSelected ? 'is-selected' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <g
        key={node.id}
        className={`fc-node ${isClickable ? 'fc-clickable' : ''} ${stateClass}`}
        onClick={() => isClickable && onNodeClick?.(node)}
        onMouseEnter={() => setHoveredNode(node.id)}
        onMouseLeave={() => setHoveredNode(null)}
        style={{ cursor: isClickable ? 'pointer' : 'default' }}
      >
        <rect
          x={node.x}
          y={node.y}
          width={w}
          height={h}
          rx={rx}
          className="fc-node-rect"
        />

        {isInProgress && (
          <rect
            x={node.x + 6}
            y={node.y + h - 4}
            width={Math.max(0, w - 12)}
            height={2.5}
            rx={1.25}
            className="fc-progress-bar"
          />
        )}

        <foreignObject x={node.x} y={node.y} width={w} height={h} style={{ pointerEvents: 'none' }}>
          <div className="fc-node-label">{node.label}</div>
        </foreignObject>

        {isDone && (
          <g transform={`translate(${node.x + w - 18}, ${node.y + 4})`}>
            <circle cx="7" cy="7" r="7" className="fc-done-badge" />
            <path
              d="M4 7l2 2 4-4"
              className="fc-done-check"
              strokeWidth="1.75"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}
      </g>
    );
  };

  const renderConnection = (conn, idx) => {
    const fromNode = nodeMap[conn.from];
    const toNode = nodeMap[conn.to];
    if (!fromNode || !toNode) return null;

    const pathD = computePath(fromNode, toNode);
    const isDashed = conn.type === 'dashed';
    const fromDone = getNodeStatus(conn.from) === 'done';
    const toDone = getNodeStatus(conn.to) === 'done';
    const bothDone = fromDone && toDone;

    return (
      <path
        key={`conn-${idx}`}
        d={pathD}
        fill="none"
        className={`fc-conn ${bothDone ? 'is-done' : ''} ${isDashed ? 'is-dashed' : ''}`}
        strokeDasharray={isDashed ? '5 5' : 'none'}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  };

  return (
    <div
      className="fc-container"
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
    >
      <svg
        width={bounds.width}
        height={bounds.height}
        viewBox={`0 0 ${bounds.width} ${bounds.height}`}
        className="fc-svg"
        style={{
          transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
          transformOrigin: '0 0',
          cursor: isPanning ? 'grabbing' : 'grab',
        }}
      >
        <g className="fc-connections">
          {connections.map((conn, idx) => renderConnection(conn, idx))}
        </g>
        <g className="fc-nodes">
          {nodes.map(renderNode)}
        </g>
      </svg>

      <div className="fc-zoom-controls" aria-label="Canvas zoom controls">
        <button type="button" onClick={() => zoomBy(-0.15)} aria-label="Zoom out" title="Zoom out">
          <Minus size={14} />
        </button>
        <span className="fc-zoom-pct">{Math.round(transform.scale * 100)}%</span>
        <button type="button" onClick={() => zoomBy(0.15)} aria-label="Zoom in" title="Zoom in">
          <Plus size={14} />
        </button>
        <button type="button" onClick={fitToView} aria-label="Fit roadmap to view" title="Fit to view">
          <Maximize2 size={13} />
        </button>
        <button type="button" onClick={resetView} aria-label="Reset zoom to 100%" title="Reset 100%">
          <RotateCcw size={13} />
        </button>
      </div>

      <div className="fc-embedded-legend" aria-label="Node legend">
        <div className="fc-legend-item">
          <span className="fc-legend-swatch is-topic" />
          <span>Core topics</span>
        </div>
        <div className="fc-legend-item">
          <span className="fc-legend-swatch is-subtopic" />
          <span>Subtopics</span>
        </div>
        <div className="fc-legend-item">
          <span className="fc-legend-swatch is-checkpoint" />
          <span>Checkpoints</span>
        </div>
        <div className="fc-legend-item">
          <span className="fc-legend-swatch is-done" />
          <span>Completed</span>
        </div>
      </div>

      <div className="fc-floating-tutor">
        <button
          type="button"
          className="fc-tutor-btn"
          onClick={() =>
            openAICoach(
              `I'm exploring the "${roadmap.title}" roadmap graph. Explain the core stages and suggest how to get started.`,
            )
          }
        >
          <span className="fc-tutor-dot" aria-hidden="true">
            <Sparkles size={13} />
          </span>
          <span className="fc-tutor-title">AI Coach</span>
          <span className="fc-tutor-sub">Ask about this roadmap</span>
        </button>
      </div>
    </div>
  );
}
