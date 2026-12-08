/** Small built-in warm-up deck: no account data, network request or AI cost to show the reminder. */
const DECK = [
  [
    'DSA',
    'When should BFS mark a node visited: when enqueuing it or when dequeuing it?',
    'Mark it when you enqueue it. Then two neighbors cannot enqueue the same node, and its first discovered distance is the shortest in an unweighted graph.',
  ],
  [
    'Computer Vision',
    'Why can overall pixel accuracy hide a poor road or water segmentation model?',
    'Most pixels may be background. A model can score highly by predicting background everywhere. Report per-class IoU and inspect confusion between classes.',
  ],
  [
    'System Design',
    'How would you keep a retried payment request from charging twice?',
    'Require an idempotency key scoped to the caller. Atomically claim it, reject mismatched inputs, and replay the recorded result. Pass a matching key to the payment provider.',
  ],
  [
    'Behavioral',
    'Describe a time you disagreed with a technical decision. What did you do?',
    'Explain the shared goal, the two options and their tradeoffs. Describe how you gathered evidence, what decision the team made, and how you supported it.',
  ],
  [
    'DSA',
    'Why does prefix sum with a hash map handle negative numbers when a variable-size sliding window may not?',
    'With negatives, expanding or shrinking can change the sum in either direction. At prefix P, count earlier prefixes P − k to find subarrays ending here with sum k. Seed the map with prefix 0.',
  ],
  [
    'Computer Vision',
    'What is the difference between IoU and Dice for a binary mask?',
    'IoU is overlap divided by union. Dice is twice the overlap divided by the sum of mask sizes. They rank the same individual mask pairs, but averaging their scores can rank models differently.',
  ],
  [
    'System Design',
    'What happens when a popular cache key expires and thousands of calls arrive together?',
    'A cache stampede can overload the origin. Coalesce requests for that key, stagger expirations with jitter, and serve stale data during refresh when correctness allows.',
  ],
  [
    'DSA',
    'When can binary search find an answer even if there is no sorted array?',
    'When a feasibility predicate flips at most once across ordered candidates. Define the bounds and invariant, then search for the first true or last true candidate.',
  ],
  [
    'Computer Vision',
    'Why should adjacent satellite image tiles not be randomly split between training and testing?',
    'Nearby tiles can share geography, textures, and even pixels. Hold out whole geographic areas or scenes to estimate performance on new locations more honestly.',
  ],
  [
    'System Design',
    'What is the tradeoff between at-least-once and at-most-once delivery?',
    'At-least-once retries can produce duplicates; make the consumer idempotent. At-most-once avoids duplicates but may lose messages if a delivery fails.',
  ],
  [
    'Behavioral',
    'Tell me about a project where you changed your mind after seeing new evidence.',
    'Name your initial view, what changed it, and the choice you made. Show how you communicated the change and what outcome you verified.',
  ],
  [
    'DSA',
    'How do you detect a cycle while topologically sorting a directed graph with Kahn’s algorithm?',
    'Process nodes with indegree zero, decrementing the indegrees of their outgoing neighbors. If fewer than V nodes are processed, the remaining subgraph contains a cycle.',
  ],
  [
    'Computer Vision',
    'Why use class-aware non-maximum suppression for object detection?',
    'Suppress overlapping boxes that predict the same class. Two different objects, such as a person and a bike, can overlap legitimately. Tune the IoU threshold and evaluate crowded scenes.',
  ],
  [
    'System Design',
    'How do you measure the quality of a RAG system separately from the generator?',
    'Measure whether retrieval finds the known evidence with recall@k or ranking metrics. Then evaluate answer correctness, faithfulness and citation support with and without the expected evidence.',
  ],
  [
    'DSA',
    'How can an LRU cache get and update entries in O(1) average time?',
    'Use a hash map from keys to nodes and a doubly linked list in recency order. Move accessed nodes to the front and evict the last node when capacity is exceeded.',
  ],
  [
    'Computer Vision',
    'What would you check if validation IoU dropped only on images taken in winter?',
    'Slice results by scene, class and acquisition conditions. Compare input distributions, preprocessing and labels; then test whether season-specific data or normalization improves a held-out winter set.',
  ],
  [
    'System Design',
    'When would you use a token bucket instead of a fixed-window rate limiter?',
    'A token bucket can allow controlled bursts while enforcing a long-run rate. A fixed window is simpler but may allow nearly twice the limit across a window boundary.',
  ],
  [
    'Behavioral',
    'How would you explain an incident you owned in an interview?',
    'Describe impact and your role, how you restored the service, and what root cause you verified. Finish with the preventive change and how you measured or tested it.',
  ],
  [
    'DSA',
    'Why does Dijkstra’s algorithm require non-negative edge weights?',
    'Once the smallest tentative distance is popped, non-negative edges guarantee a later path cannot improve it. A negative edge breaks that guarantee; consider Bellman–Ford when appropriate.',
  ],
  [
    'Computer Vision',
    'Why might accuracy improve while recall for a rare object gets worse?',
    'Majority-class wins can outweigh rare-class misses. Look at precision and recall by class, review examples at different thresholds, and choose a threshold tied to the cost of false negatives.',
  ],
  [
    'System Design',
    'What problem does a transactional outbox solve?',
    'It writes the business change and a publish intent in the same database transaction. A worker publishes intents afterward. Duplicates are still possible, so consumers must deduplicate or be idempotent.',
  ],
  [
    'DSA',
    'How do you distinguish a problem for union-find from one for shortest-path BFS?',
    'Union-find tracks connectivity under merges and can quickly say whether two nodes share a component. BFS also exposes distance and paths in an unweighted graph.',
  ],
  [
    'Computer Vision',
    'How do you keep letterboxing from shifting detected boxes when drawing them on the original image?',
    'Record the resize scale and padding. Subtract the padding from predicted coordinates, divide by the scale, then clip to the original image bounds.',
  ],
  [
    'System Design',
    'How do you decide when an API should retry a failed downstream call?',
    'Retry transient failures only where the operation is safe or idempotent. Use bounded exponential backoff, jitter, and a deadline. Respect Retry-After when provided.',
  ],
  [
    'Behavioral',
    'How would you show impact when your project has no revenue metric?',
    'Choose an outcome the user or team actually felt: latency, completion time, manual steps, reliability, or adoption. Give the baseline, result, and how it was measured.',
  ],
  [
    'DSA',
    'What does a monotonic stack let you find without comparing every pair of array elements?',
    'It can find the next or previous greater or smaller element. Pop elements while the current one resolves them. Each index is pushed and popped at most once, so the scan is O(n).',
  ],
  [
    'Computer Vision',
    'When is nearest-neighbor resizing appropriate for segmentation?',
    'Use it for categorical masks so interpolation does not invent class IDs. Image pixels and continuous logits can use other interpolation methods suited to the model.',
  ],
  [
    'System Design',
    'How would you release a new model without immediately exposing everyone to it?',
    'Replay or shadow traffic first. Canary a small share, compare quality, latency and costs to a control, and use stop thresholds and an easy rollback.',
  ],
] as const;

export const DAILY_PRACTICE_HORIZON = 21;
export const DAILY_PRACTICE_TITLE = 'LabNinja · Daily Practice';
const DAY_MS = 86_400_000;
const EPOCH = Date.UTC(2026, 0, 1);

export function dailyPracticeDate(date = new Date()): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0'))
    .join('-');
}

export function parsePracticeDate(key: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const day = Date.parse(key + 'T00:00:00.000Z');
  return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === key ? day : null;
}

export function dailyPracticeForDate(key: string) {
  const day = parsePracticeDate(key);
  if (day === null) return null;
  const index = ((day - EPOCH) / DAY_MS) % DECK.length;
  const [topic, question, answer] = DECK[(index + DECK.length) % DECK.length];
  return { date: key, topic, question, answer };
}

export function dailyPracticeHref(key: string) {
  return '/daily-session?daily-practice=' + encodeURIComponent(key) + '#daily-practice';
}

export function dailyReminderHour(hour: number) {
  return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 9;
}

/** Use the device's wall-clock time for each day (not 24h increments across DST). */
export function upcomingDailyPractice(hour: number, now = new Date()) {
  const upcoming: Array<{ at: Date; date: string; body: string; href: string }> = [];
  for (let offset = 0; upcoming.length < DAILY_PRACTICE_HORIZON; offset++) {
    const at = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + offset,
      dailyReminderHour(hour)
    );
    if (at.getTime() <= now.getTime() + 1000) continue;
    const date = dailyPracticeDate(at);
    const card = dailyPracticeForDate(date)!;
    upcoming.push({ at, date, body: card.question, href: dailyPracticeHref(date) });
  }
  return upcoming;
}
