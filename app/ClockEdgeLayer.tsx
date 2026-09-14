import {
  buildClockArrowPath,
  type ClockArrows,
  type ClockArrowTool,
  type ClockEdge,
} from './clock-edges';

type Props = {
  signalName: string;
  edges: ClockEdge[];
  arrows?: ClockArrows;
  tool: ClockArrowTool;
  rowTop: number;
  toX: (time: number) => number;
  formatTime: (time: number) => string;
  onChange: (key: string, direction: Exclude<ClockArrowTool, 'move'>) => void;
};

export default function ClockEdgeLayer({
  signalName, edges, arrows, tool, rowTop, toX, formatTime, onChange,
}: Props) {
  if (tool === 'move' && !arrows) return null;

  return (
    <g className="clock-edge-layer">
      {edges.map((edge, index) => {
        const x = toX(edge.time);
        const direction = arrows?.[edge.key];
        if (tool === 'move' && !direction) return null;
        const label = `${signalName} 第 ${edge.cycle + 1} 个${edge.level ? '上升沿' : '下降沿'}（${formatTime(edge.time)} ns）`;
        const current = direction === 'up' ? '上箭头' : direction === 'down' ? '下箭头' : '无箭头';
        const action = tool === 'erase' ? '移除箭头' : tool === 'up' ? '添加上箭头' : '添加下箭头';
        const left = Math.max(x - 9, index > 0 ? (toX(edges[index - 1].time) + x) / 2 : x - 9);
        const right = Math.min(x + 9, index + 1 < edges.length ? (toX(edges[index + 1].time) + x) / 2 : x + 9);

        return (
          <g key={edge.key}>
            {direction && (
              <path
                className="clock-edge-arrow"
                data-edge={edge.key}
                data-direction={direction}
                d={buildClockArrowPath(direction)}
                transform={`translate(${x} ${rowTop + 29}) scale(1.5)`}
              >
                <title>{`${label}：${current}`}</title>
              </path>
            )}
            {tool !== 'move' && (
              <g
                className="clock-edge-target"
                role="button"
                tabIndex={0}
                aria-label={`${label}：${current}，点击${action}`}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onChange(edge.key, tool);
                }}
                onKeyDown={(event) => {
                  // Editing an arrow must not trigger the canvas's shift shortcut.
                  if (event.key === 'Escape') return;
                  event.stopPropagation();
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onChange(edge.key, tool);
                  } else if (event.key === 'Delete' || event.key === 'Backspace') {
                    event.preventDefault();
                    onChange(edge.key, 'erase');
                  }
                }}
              >
                <rect x={left} y={rowTop + 26} width={right - left} height={36} rx={3} />
                <title>{`${label}：${current}；点击${action}，Delete 移除`}</title>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}
