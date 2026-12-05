'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/ui/AppIcon';
import { DifficultyTag } from '../labs/common/LabTags';
import type { LabProgressApi } from '../labs/common/useLabProgress';
import type { DSATopic } from '../labs/dsa-lab/types';
import { cataloguePatterns, mastery, topicHref, type JourneyData } from './model';
import styles from './journey.module.css';

const INTUITION: Record<string, string> = {
  'two pointers':
    'Keep two positions and use an invariant to discard candidates safely. Look for sorted input, pairs, or a decision about which end can move.',
  'prefix sum & cumulative logic':
    'Store cumulative information so a range can be recovered from two boundaries. Check whether an empty prefix has to be represented.',
  'sliding window':
    'Maintain the state of a contiguous range as each boundary moves. Identify exactly when the window becomes invalid and what restores it.',
  'bfs / dfs on graphs':
    'Represent relationships as edges, then choose whether to explore by distance or by branch. Distinguish a node you are visiting from one you have finished.',
  'binary search (on answer)':
    'Search possible answers when feasibility changes in one direction. First write and test the predicate, then decide whether you need the first or last feasible answer.',
  backtracking:
    'Build a candidate one decision at a time, undo each decision on return, and prune only branches that cannot yield a valid result.',
  'bit manipulation':
    'Use binary representation to express flags, parity, or cancellation compactly. Check signed values, masks, and the meaning of each shift.',
  'dynamic programming (1d)':
    'Define what each index represents and which smaller states determine it. Start with the base cases and check whether state can be compressed.',
  'dynamic programming (2d)':
    'Track two independent dimensions such as two prefixes or grid coordinates. The table order must satisfy every transition dependency.',
  'fast & slow pointers':
    'Move two cursors at different speeds to expose relative distance information. Identify the stopping condition and check a single node or a cycle.',
  greedy:
    'Make a local choice only after you can justify that an optimal solution can include it. Try to break the rule with a small counterexample.',
  'hashmap & frequency counting':
    'Store the smallest useful summary about elements already seen. Pick a stable key and be precise about whether you need a count, an index, or membership.',
  'heap / priority queue':
    'Keep the current extreme available while candidates arrive. Decide which side of a top-k partition belongs at the heap root.',
  intervals:
    'Sort intervals by the endpoint that makes the next decision simple. Decide how touching endpoints behave before merging or selecting.',
  'linked list manipulation':
    'Update references in an order that preserves access to the unprocessed nodes. A dummy head can make boundary cases uniform.',
  'matrix / 2d traversal':
    'Treat cells as coordinates with explicit boundaries and neighbours. Separate visiting a cell from discovering it so repeated work stays bounded.',
  'monotonic stack':
    'Keep unresolved candidates in order and pop when a new value answers their query. Decide how equality affects the invariant.',
  'tree traversal & dfs':
    'Make each call answer a precise question about its subtree. Decide whether to process the node before, between, or after its children.',
  'trie (prefix tree)':
    'Share work across strings with a common prefix. Keep an explicit end-of-word marker so a prefix and a complete word stay distinct.',
  'union-find (disjoint set)':
    'Maintain groups under repeated merges. Use representatives to check connectivity and rank or size to keep paths short.',
};

const DIFFICULTY_ORDER: Record<string, number> = { Easy: 0, Medium: 1, Hard: 2 };

function topicState(topic: DSATopic, data: JourneyData, progress: LabProgressApi, now: number) {
  const evidence = data.evidence[topic.id];
  return {
    mastery: mastery(evidence, Boolean(data.visits[topic.id]), progress.isDone(topic.id)),
    due: Boolean(evidence?.review && evidence.review.due <= now),
  };
}

export default function Roadmap({
  topics,
  data,
  progress,
  now,
  library = false,
  practice = false,
}: {
  topics: DSATopic[];
  data: JourneyData;
  progress: LabProgressApi;
  now: number;
  library?: boolean;
  practice?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [status, setStatus] = useState('');
  const [compact, setCompact] = useState(library || practice);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [collapsedMatches, setCollapsedMatches] = useState<string[]>([]);
  const setSearch = (value: string) => {
    setQuery(value);
    setCollapsedMatches([]);
  };
  const panelRefs = useRef(new Map<string, HTMLElement>());
  const jumpTo = useRef<string | null>(null);
  const patterns = cataloguePatterns(topics);
  const current =
    topics.find((topic) => topic.id === data.position?.topicId) ??
    topics.find((topic) => !progress.isDone(topic.id));
  const normalized = query.trim().toLocaleLowerCase();

  const visible = patterns.flatMap((pattern) => {
    const matches = pattern.problems.filter((topic) => {
      const state = topicState(topic, data, progress, now);
      return (
        (!normalized ||
          `${topic.name} ${topic.category} ${topic.brief}`
            .toLocaleLowerCase()
            .includes(normalized)) &&
        (!difficulty || topic.difficulty === difficulty) &&
        (!status || (status === 'Due for revision' ? state.due : state.mastery === status))
      );
    });
    return matches.length ? [{ ...pattern, matches }] : [];
  });

  useEffect(() => {
    if (!jumpTo.current) return;
    const panel = panelRefs.current.get(jumpTo.current);
    if (!panel) return;
    jumpTo.current = null;
    panel.scrollIntoView({ block: 'start' });
    panel.querySelector('button')?.focus({ preventScroll: true });
  }, [expanded]);

  const jump = () => {
    if (!current) return;
    setSearch('');
    setDifficulty('');
    setStatus('');
    jumpTo.current = current.category;
    setExpanded((names) => [...new Set([...names, current.category])]);
  };

  return (
    <section aria-labelledby="roadmap-title">
      <div className={styles.sectionHead}>
        <div>
          <h2 id="roadmap-title">
            {practice ? 'Choose a problem' : library ? 'Browse the catalogue' : 'DSA roadmap'}
          </h2>
          <p>
            {patterns.length} patterns · {topics.length} problems
          </p>
        </div>
        {current && (
          <button type="button" className={styles.button} onClick={jump}>
            <Icon name="MapPinIcon" size={16} /> Current milestone
          </button>
        )}
      </div>
      <div className={styles.filters}>
        <label className={styles.search}>
          <Icon name="MagnifyingGlassIcon" size={18} />
          <input
            type="search"
            placeholder="Search patterns and problems"
            value={query}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search patterns and problems"
          />
        </label>
        <select
          aria-label="Filter by difficulty"
          value={difficulty}
          onChange={(event) => setDifficulty(event.target.value)}
        >
          <option value="">All difficulties</option>
          {[...new Set(topics.map((topic) => topic.difficulty).filter(Boolean))].map((level) => (
            <option key={level}>{level}</option>
          ))}
        </select>
        <select
          aria-label="Filter by learning status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="">All statuses</option>
          {[
            'Due for revision',
            'Unexplored',
            'Learning',
            'Developing',
            'Proficient',
            'Mastered',
          ].map((state) => (
            <option key={state}>{state}</option>
          ))}
        </select>
        <button
          type="button"
          className={styles.button}
          aria-pressed={compact}
          onClick={() => setCompact(!compact)}
        >
          <Icon name={compact ? 'ListBulletIcon' : 'MapIcon'} size={16} /> Compact view
        </button>
      </div>
      {visible.length > 0 && (
        <div className={styles.patternActions}>
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              setExpanded(visible.map(({ name }) => name));
              setCollapsedMatches([]);
            }}
          >
            Expand all
          </button>
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              setExpanded([]);
              setCollapsedMatches(visible.map(({ name }) => name));
            }}
          >
            Collapse all
          </button>
        </div>
      )}
      {!visible.length && <p className={styles.empty}>No problems match these filters.</p>}
      <ol className={styles.path} data-compact={compact}>
        {visible.map(({ name, problems, matches, index }) => {
          const done = progress.countDone(problems.map(({ id }) => id));
          const states = problems.map((topic) => topicState(topic, data, progress, now));
          const practiced = problems.filter(({ id }) => {
            const evidence = data.evidence[id];
            return (
              evidence?.independentAttemptedAt ||
              evidence?.independentSolvedAt ||
              Object.keys(evidence?.attempts ?? {}).length > 0
            );
          }).length;
          const mastered = states.filter((state) => state.mastery === 'Mastered').length;
          const due = states.filter((state) => state.due).length;
          const active =
            expanded.includes(name) || (!!normalized && !collapsedMatches.includes(name));
          const state = due
            ? 'Needs revision'
            : mastered === problems.length
              ? 'Mastered'
              : practiced === problems.length
                ? 'Practiced'
                : done || states.some((state) => state.mastery !== 'Unexplored')
                  ? 'In progress'
                  : current?.category === name
                    ? 'Ready to learn'
                    : 'Not started';
          const ordered = [...matches].sort(
            (a, b) => (DIFFICULTY_ORDER[a.difficulty] ?? 3) - (DIFFICULTY_ORDER[b.difficulty] ?? 3)
          );
          const recommended = ordered.find((topic) => !progress.isDone(topic.id)) ?? ordered[0];
          const prerequisites = [
            ...new Set(problems.flatMap((topic) => topic.prerequisites ?? [])),
          ];
          const id = `pattern-${index}`;
          return (
            <li key={name} className={styles.milestone}>
              <span aria-hidden="true" className={styles.marker} data-status={state}>
                {state === 'Mastered' || state === 'Practiced' ? (
                  <Icon name="CheckIcon" size={16} />
                ) : (
                  index + 1
                )}
              </span>
              <article
                className={styles.milestoneBody}
                data-current={current?.category === name}
                ref={(node) => {
                  if (node) panelRefs.current.set(name, node);
                  else panelRefs.current.delete(name);
                }}
              >
                <button
                  type="button"
                  className={styles.milestoneHead}
                  aria-expanded={active}
                  aria-controls={id}
                  onClick={() => {
                    setExpanded((old) =>
                      active ? old.filter((entry) => entry !== name) : [...new Set([...old, name])]
                    );
                    setCollapsedMatches((old) =>
                      active ? [...new Set([...old, name])] : old.filter((entry) => entry !== name)
                    );
                  }}
                >
                  <span>
                    <strong>{name}</strong>
                    <small>
                      {done}/{problems.length} completed
                      {current?.category === name && ' · Current milestone'}
                    </small>
                  </span>
                  <span className={styles.milestoneState}>
                    <span>{state}</span>
                    <Icon name={active ? 'ChevronUpIcon' : 'ChevronDownIcon'} size={16} />
                  </span>
                </button>
                {active && (
                  <div id={id} className={styles.milestoneDetail}>
                    {INTUITION[name.toLocaleLowerCase()] && (
                      <p>{INTUITION[name.toLocaleLowerCase()]}</p>
                    )}
                    <div className={styles.patternFacts}>
                      {[
                        ...new Set(problems.map(({ difficulty }) => difficulty).filter(Boolean)),
                      ].map((level) => (
                        <span key={level}>
                          {problems.filter((topic) => topic.difficulty === level).length}{' '}
                          {level.toLowerCase()}
                        </span>
                      ))}
                      <span>
                        {mastered}/{problems.length} mastered
                      </span>
                      {due > 0 && <span>{due} due for revision</span>}
                    </div>
                    {prerequisites.length > 0 && (
                      <p>Suggested prerequisites · {prerequisites.join(', ')}</p>
                    )}
                    <div className={styles.patternActions}>
                      <Link
                        className={styles.primary}
                        href={`${topicHref(recommended.id)}${practice ? '&mode=independent' : ''}`}
                      >
                        {practice
                          ? 'Start practice'
                          : progress.isDone(recommended.id)
                            ? 'Revisit pattern'
                            : 'Start recommended problem'}{' '}
                        <Icon name="ArrowRightIcon" size={16} />
                      </Link>
                    </div>
                    <ol aria-label="Suggested problem order" className={styles.problemPath}>
                      {ordered.map((topic) => {
                        const topicStatus = topicState(topic, data, progress, now);
                        return (
                          <li key={topic.id}>
                            <Link
                              href={`${topicHref(topic.id)}${practice ? '&mode=independent' : ''}`}
                            >
                              <Icon
                                name={
                                  progress.isDone(topic.id) ? 'CheckCircleIcon' : 'DocumentTextIcon'
                                }
                                size={17}
                              />
                              <strong>{topic.name}</strong>
                              <DifficultyTag difficulty={topic.difficulty} />
                              <small>
                                {topicStatus.due ? 'Due for revision' : topicStatus.mastery}
                              </small>
                            </Link>
                          </li>
                        );
                      })}
                    </ol>
                    <Link
                      href={`${topicHref(ordered.at(-1)!.id)}&mode=independent&assessment=1`}
                      className={styles.textLink}
                    >
                      Take the pattern assessment
                    </Link>
                  </div>
                )}
              </article>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
