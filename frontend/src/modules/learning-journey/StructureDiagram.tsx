import { useId } from 'react';
import { graphNeighbors } from './visualizers';
import styles from './journey.module.css';

export default function StructureDiagram({
  type,
  values,
  active,
}: {
  type: 'queue' | 'tree';
  values: number[];
  active: number[];
}) {
  const arrow = useId();
  const width = 480;
  const height = type === 'tree' ? 198 : 230;
  const nodes = values.map((value, index) => {
    if (type === 'tree') {
      const level = Math.floor(Math.log2(index + 1));
      const rowCount = 2 ** level;
      const column = index - rowCount + 1;
      return { value, x: ((column + 0.5) * width) / rowCount, y: 20 + level * 38 };
    }
    const angle = (index * 2 * Math.PI) / values.length - Math.PI / 2;
    return {
      value: index,
      x: width / 2 + 188 * Math.cos(angle),
      y: height / 2 + 94 * Math.sin(angle),
    };
  });
  return (
    <svg className={styles.structure} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <defs>
        <marker
          id={arrow}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto"
        >
          <path d="M0 0 L10 5 L0 10 Z" />
        </marker>
      </defs>
      {nodes.flatMap((source, index) => {
        const neighbors =
          type === 'tree'
            ? [index * 2 + 1, index * 2 + 2].filter((target) => target < nodes.length)
            : graphNeighbors(values, index);
        return neighbors.map((target) => {
          const end = nodes[target];
          const distance = Math.hypot(end.x - source.x, end.y - source.y);
          if (distance === 0)
            return (
              <path
                className={styles.structureEdge}
                key={`${index}:${target}`}
                d={`M ${source.x - 8} ${source.y - 9} c -20 -24 36 -26 16 0`}
                markerEnd={`url(#${arrow})`}
              />
            );
          const scale = 15 / distance;
          return (
            <line
              className={styles.structureEdge}
              key={`${index}:${target}`}
              x1={source.x + (end.x - source.x) * scale}
              y1={source.y + (end.y - source.y) * scale}
              x2={end.x - (end.x - source.x) * scale}
              y2={end.y - (end.y - source.y) * scale}
              markerEnd={type === 'queue' ? `url(#${arrow})` : undefined}
            />
          );
        });
      })}
      {nodes.map(({ value, x, y }, index) => (
        <g className={styles.structureNode} key={index} data-active={active.includes(index)}>
          <circle cx={x} cy={y} r={12} />
          <text x={x} y={y + 4} textAnchor="middle">
            {value}
          </text>
        </g>
      ))}
    </svg>
  );
}
