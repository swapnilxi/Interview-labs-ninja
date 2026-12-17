export interface TraceFrame {
  active: number[];
  explanation: string;
  values: Record<string, number | string>;
  line?: number;
}

export function containerTrace(heights: number[]): TraceFrame[] {
  const frames: TraceFrame[] = [];
  let left = 0;
  let right = heights.length - 1;
  let best = 0;
  while (left < right) {
    const width = right - left;
    const limit = Math.min(heights[left], heights[right]);
    const area = width * limit;
    best = Math.max(best, area);
    const moveLeft = heights[left] <= heights[right];
    frames.push({
      active: [left, right],
      values: {
        Left: left,
        Right: right,
        Width: width,
        'Limiting height': limit,
        'Current area': area,
        'Best area': best,
      },
      explanation: `Move the ${moveLeft ? 'left' : 'right'} pointer. With the shorter boundary fixed, a narrower container cannot improve this area.`,
      line: moveLeft ? 6 : 8,
    });
    if (moveLeft) left++;
    else right--;
  }
  frames.push({
    active: [left],
    values: { 'Best area': best },
    explanation: 'The pointers met. Every discarded boundary was unable to improve the best area.',
    line: 9,
  });
  return frames;
}

function prefixTrace(values: number[]): TraceFrame[] {
  const prefix = [0];
  return values.map((value, index) => {
    prefix.push(prefix[index] + value);
    return {
      active: [index],
      values: { Index: index, Value: value, Prefix: prefix.join(', ') },
      explanation: `Add ${value} to the previous total. To sum an inclusive range [l, r], subtract prefix[l] from prefix[r + 1].`,
    };
  });
}

function windowTrace(values: number[]): TraceFrame[] {
  const width = Math.min(3, values.length);
  let sum = values.slice(0, width).reduce((a, b) => a + b, 0);
  let best = -Infinity;
  return values.slice(width - 1).map((value, offset) => {
    if (offset) sum += value - values[offset - 1];
    best = Math.max(sum, best);
    return {
      active: Array.from({ length: width }, (_, index) => offset + index),
      values: { Left: offset, Right: offset + width - 1, Sum: sum, Best: best },
      explanation: offset
        ? `Remove ${values[offset - 1]} and add ${value}. The window keeps its width.`
        : `Sum the first ${width} elements to initialize the window.`,
    };
  });
}

function stackTrace(values: number[]): TraceFrame[] {
  const stack: number[] = [];
  return values.map((value, index) => {
    const popped: number[] = [];
    while (stack.length && values[stack.at(-1)!] < value) popped.push(stack.pop()!);
    stack.push(index);
    return {
      active: [...stack],
      values: {
        Index: index,
        Value: value,
        Stack: stack.map((i) => values[i]).join(', '),
        'Resolved indices': popped.join(', ') || 'None',
      },
      explanation: popped.length
        ? 'The new value is the next greater value for each popped index. Push the current index afterward.'
        : 'Push the current index. No earlier stack entry is smaller.',
    };
  });
}

export function graphNeighbors(values: number[], node: number) {
  return [...new Set([node + 1, node + values[node]])].filter(
    (target) => target >= 0 && target < values.length
  );
}

function adjacencyTrace(values: number[]): TraceFrame[] {
  const visited = new Set<number>([0]);
  const queue = [0];
  const frames: TraceFrame[] = [];
  while (queue.length) {
    const node = queue.shift()!;
    const candidates = graphNeighbors(values, node);
    const added = candidates.filter((target) => {
      if (visited.has(target)) return false;
      visited.add(target);
      queue.push(target);
      return true;
    });
    frames.push({
      active: [node, ...queue],
      values: { Node: node, Queue: queue.join(', ') || 'Empty', Visited: [...visited].join(', ') },
      explanation: added.length
        ? `Visit vertex ${node}, then enqueue ${added.join(', ')} once each.`
        : `Visit vertex ${node}. Its outgoing edges reach no new vertices.`,
    });
  }
  return frames;
}

function treeTrace(values: number[]): TraceFrame[] {
  const frames: TraceFrame[] = [];
  const path: number[] = [];
  const output: number[] = [];
  const visit = (index: number) => {
    if (index >= values.length) return;
    path.push(index);
    frames.push({
      active: [...path],
      values: {
        Node: values[index],
        Stack: path.map((i) => values[i]).join(' → '),
        Output: output.join(', ') || 'Empty',
      },
      explanation: 'Enter this node and recurse into its left child.',
    });
    visit(index * 2 + 1);
    output.push(values[index]);
    frames.push({
      active: [...path],
      values: {
        Node: values[index],
        Stack: path.map((i) => values[i]).join(' → '),
        Output: output.join(', '),
      },
      explanation: 'Record the node after visiting its left child, then recurse right.',
    });
    visit(index * 2 + 2);
    path.pop();
  };
  visit(0);
  return frames;
}

function listTrace(values: number[]): TraceFrame[] {
  return values.map((value, index) => ({
    active: [index],
    values: {
      Current: value,
      Next: values[index + 1] ?? 'null',
      'Reversed prefix': values
        .slice(0, index + 1)
        .reverse()
        .join(' → '),
    },
    explanation: 'Save the next node, reverse this link, and advance to the saved node.',
  }));
}

function dpTrace(values: number[]): TraceFrame[] {
  const dp = [0];
  return values.map((value, index) => {
    dp.push(Math.max(dp[index], value + (dp[index - 1] ?? 0)));
    return {
      active: [index],
      values: {
        Index: index,
        Skip: dp[index],
        Take: value + (dp[index - 1] ?? 0),
        Table: dp.join(', '),
      },
      explanation:
        'The best non-adjacent sum either skips this value or adds it to the best prefix that ends two places earlier.',
    };
  });
}

function arrayTrace(values: number[]): TraceFrame[] {
  let best = -Infinity;
  return values.map((value, index) => {
    best = Math.max(value, best);
    return {
      active: [index],
      values: { Index: index, Value: value, Maximum: best },
      explanation: 'Compare the current element with the best value seen in the prefix.',
    };
  });
}

export const VISUALIZERS = {
  container: {
    title: 'Container With Most Water',
    example: [1, 8, 6, 2, 5, 4, 8, 3, 7],
    trace: containerTrace,
  },
  array: { title: 'Array scan', example: [3, 1, 7, 2, 6], trace: arrayTrace },
  prefix: { title: 'Prefix sum', example: [3, -1, 2, -4, 6], trace: prefixTrace },
  window: { title: 'Fixed sliding window', example: [2, 4, 1, 6, 2, 7], trace: windowTrace },
  stack: { title: 'Monotonic stack', example: [4, 2, 3, 1, 7], trace: stackTrace },
  queue: { title: 'Queue and graph traversal', example: [3, 2, 1, 0, 2, 1], trace: adjacencyTrace },
  tree: {
    title: 'In-order tree traversal and recursion',
    example: [4, 2, 6, 1, 3, 5, 7],
    trace: treeTrace,
  },
  list: { title: 'Reverse a linked list', example: [1, 2, 3, 4, 5], trace: listTrace },
  dp: { title: 'Non-adjacent sum DP table', example: [2, 7, 9, 3, 1], trace: dpTrace },
} as const;

export type VisualizerId = keyof typeof VISUALIZERS;

export function parseValues(raw: string, nonnegative: boolean): number[] | null {
  const parts = raw.trim().split(/[\s,]+/);
  if (parts.length < 2 || parts.length > 24 || parts.some((part) => !/^-?\d+$/.test(part)))
    return null;
  const values = parts.map(Number);
  return values.every(
    (value) => Number.isInteger(value) && Math.abs(value) <= 1000 && (!nonnegative || value >= 0)
  )
    ? values
    : null;
}
