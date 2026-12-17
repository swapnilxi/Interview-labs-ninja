'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Icon from '@/components/ui/AppIcon';
import GoalTimelineBoard from './GoalTimelineBoard';
import CreateGoalModal from './CreateGoalModal';
import GoalDetailModal from './GoalDetailModal';
import { GoalNode, GoalLevel, goalService } from '@/lib/services/goalService';
import { confirmDialog } from '@/lib/ui/confirm';

interface GoalsProps {
  model: 'ollama' | 'gemini';
}

function flattenTree(nodes: GoalNode[]): GoalNode[] {
  const out: GoalNode[] = [];
  const walk = (list: GoalNode[]) => {
    for (const n of list) {
      out.push(n);
      if (n.children && n.children.length) walk(n.children);
    }
  };
  walk(nodes);
  return out;
}

function getRelatedIds(id: number, byId: Map<number, GoalNode>): Set<number> {
  const related = new Set<number>([id]);

  let cur = byId.get(id);
  while (cur?.parent_id != null) {
    related.add(cur.parent_id);
    cur = byId.get(cur.parent_id);
  }

  const stack = [id];
  while (stack.length) {
    const cid = stack.pop()!;
    for (const n of byId.values()) {
      if (n.parent_id === cid && !related.has(n.id)) {
        related.add(n.id);
        stack.push(n.id);
      }
    }
  }
  return related;
}

export default function Goals({ model }: GoalsProps) {
  const [tree, setTree] = useState<GoalNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadVersion = useRef(0);
  const [aiError, setAiError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [busy, setBusy] = useState<Record<number, string | undefined>>({});
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createLevel, setCreateLevel] = useState<GoalLevel>('daily');
  const [editingGoal, setEditingGoal] = useState<GoalNode | null>(null);

  const loadTree = useCallback(async () => {
    const version = ++loadVersion.current;
    try {
      const fetched = await goalService.fetchGoalTreeStrict();
      if (version !== loadVersion.current) return;
      setTree(fetched);
      setLoadError(null);
    } catch (err) {
      if (version === loadVersion.current) setLoadError(err instanceof Error ? err.message : 'Couldn’t load your goals.');
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTree();
  }, [loadTree]);

  const allGoals = useMemo(() => flattenTree(tree), [tree]);
  const byId = useMemo(() => new Map(allGoals.map((g) => [g.id, g])), [allGoals]);
  const relatedIds = useMemo(
    () => (selectedId != null ? getRelatedIds(selectedId, byId) : null),
    [selectedId, byId]
  );

  const setNodeBusy = (id: number, action?: string) => {
    setBusy((prev) => ({ ...prev, [id]: action }));
  };

  const handleAddAtLevel = (level: GoalLevel) => {
    setCreateLevel(level);
    setShowCreateModal(true);
  };

  const handleDelete = async (node: GoalNode) => {
    const confirmed = await confirmDialog({
      title: `Delete "${node.title}"?`,
      message: 'This also deletes everything chunked under it. It can\'t be undone.',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!confirmed) return;
    try {
      await goalService.deleteGoal(node.id);
      if (selectedId === node.id) setSelectedId(null);
      await loadTree();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to delete goal.');
    }
  };

  const handleDiveDeeper = async (node: GoalNode) => {
    setAiError(null);
    setNodeBusy(node.id, 'dive-deeper');
    try {
      await goalService.diveDeeper(node.id, model);
      await loadTree();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI breakdown failed.');
    } finally {
      setNodeBusy(node.id, undefined);
    }
  };

  const handleChunk = async (node: GoalNode) => {
    setAiError(null);
    setNodeBusy(node.id, 'chunk');
    try {
      await goalService.chunkIt(node.id, model);
      await loadTree();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI chunking failed.');
    } finally {
      setNodeBusy(node.id, undefined);
    }
  };

  const handleMove = async (node: GoalNode, dest: 'smart' | 'quick' | 'plan') => {
    setNodeBusy(node.id, `move-${dest}`);
    try {
      // These return null on failure (and the service toasts why), so there is nothing to
      // catch for a rejected request — but an unexpected throw shouldn't escape unhandled.
      if (dest === 'smart') await goalService.moveToSmart(node.id);
      else if (dest === 'quick') await goalService.moveToQuick(node.id);
      else await goalService.moveToPlan(node.id);
      await loadTree();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : `Couldn't move "${node.title}".`);
    } finally {
      setNodeBusy(node.id, undefined);
    }
  };

  return (
    <div className="relative flex flex-col gap-[1.25rem] sm:gap-[1.75rem]">
      {/* Section header: what this tab is, and its one primary action. */}
      <div className="todo-section-head">
        <div className="min-w-0">
          <h2 className="todo-section-title font-semibold">Goals</h2>
          <p className="todo-section-sub">
            Set a goal at any time horizon, then break it down
          </p>
        </div>
        <button
          onClick={() => handleAddAtLevel('main')}
          className="todo-btn todo-btn-primary shrink-0 px-4"
        >
          <Icon name="PlusIcon" size={16} /> New goal
        </button>
      </div>

      {/* AI/action error */}
      {aiError && (
        <div className="todo-alert todo-alert-error" role="alert">
          <Icon name="ExclamationTriangleIcon" size={16} className="mt-0.5 shrink-0" />
          <p className="flex-1 text-[13px] leading-relaxed text-inherit">{aiError}</p>
          <button
            onClick={() => setAiError(null)}
            aria-label="Dismiss"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full opacity-70 hover:opacity-100"
          >
            <Icon name="XMarkIcon" size={14} />
          </button>
        </div>
      )}

      {loadError && (
        <div className="todo-alert todo-alert-error" role="alert">
          <p className="flex-1">{loadError}</p>
          <button type="button" onClick={() => void loadTree()} className="todo-btn todo-btn-ghost">Retry</button>
        </div>
      )}

      {/* Board */}
      <div>
        {loading ? (
          <div className="flex gap-4 overflow-hidden" aria-busy="true" aria-label="Loading goals">
            {[0, 1].map((i) => (
              <div key={i} className="goal-column w-[82vw] shrink-0 p-4 sm:w-[260px]">
                <div className="skeleton mb-4 h-4 w-[6rem] rounded-full" />
                <div className="skeleton mb-3 h-20 rounded-[14px]" />
                <div className="skeleton h-20 rounded-[14px]" />
              </div>
            ))}
          </div>
        ) : loadError && tree.length === 0 ? null : (
          <GoalTimelineBoard
            allGoals={allGoals}
            byId={byId}
            selectedId={selectedId}
            relatedIds={relatedIds}
            busy={busy}
            onSelect={setSelectedId}
            onEdit={setEditingGoal}
            onDelete={handleDelete}
            onDiveDeeper={handleDiveDeeper}
            onChunk={handleChunk}
            onMove={handleMove}
            onAddAtLevel={handleAddAtLevel}
          />
        )}
      </div>

      {/* Modals */}
      {showCreateModal && (
        <CreateGoalModal
          defaultLevel={createLevel}
          allGoals={allGoals}
          onClose={() => setShowCreateModal(false)}
          onSuccess={async () => {
            setShowCreateModal(false);
            await loadTree();
          }}
        />
      )}

      {editingGoal && (
        <GoalDetailModal
          goal={editingGoal}
          allGoals={allGoals}
          onClose={() => setEditingGoal(null)}
          onSaved={async () => {
            setEditingGoal(null);
            await loadTree();
          }}
        />
      )}
    </div>
  );
}
