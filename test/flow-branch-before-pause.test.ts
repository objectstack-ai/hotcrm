// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import stack from './helpers/composed-stack';

/**
 * ═══ A flow branches through a decision before it pauses (#2935) ══════════
 *
 * ObjectStack after 19.0.0-next.3 (objectstack#38970, migration entry
 * `19.flow-concurrent-branch-durable-pause-refused`) refuses a node that is
 * not a `decision` when one of its conditioned out-edges reaches a node that
 * parks the run (a screen) beside other out-edges: the host reads it as two
 * concurrent branches, one of which pauses. Such a host refuses the WHOLE
 * artifact on load, so every HotCRM package vanished from staging when
 * 7.0.1's quote generation did this (`notify_owner` → two result screens).
 *
 * The installed platform (19.0.0-next.3) does not refuse it yet, so nothing
 * else in this repository would notice a regression: this file does. A branch
 * belongs on a `decision` node, whose out-edges are alternatives.
 */

type Rec = Record<string, any>;
const flows: Rec[] = (stack as any).flows ?? [];

/** Node types that park a run until a person or the clock resumes it. */
const PARKING = new Set(['screen']);

function offenders(flow: Rec): string[] {
    const nodes: Rec[] = flow.nodes ?? [];
    const edges: Rec[] = flow.edges ?? [];
    const typeOf = new Map(nodes.map((n) => [n.id, n.type]));
    const out: string[] = [];
    for (const node of nodes) {
        if (node.type === 'decision') continue;
        const from = edges.filter((e) => e.source === node.id);
        if (from.length < 2) continue;
        for (const e of from) {
            if (e.type === 'conditional' && PARKING.has(typeOf.get(e.target))) {
                out.push(`${flow.name}: ${node.id} -[${e.id}]-> ${e.target} (${typeOf.get(e.target)})`);
            }
        }
    }
    return out;
}

describe('a flow branches through a decision before it pauses (#2935)', () => {
    it('reads the composed flows', () => {
        expect(flows.length).toBeGreaterThan(10);
        expect(flows.some((f) => f.name === 'quote_generation')).toBe(true);
    });

    it('no non-decision node sends a conditioned edge into a screen beside other edges', () => {
        expect(flows.flatMap(offenders)).toEqual([]);
    });

    it('SENTINEL: the shape 7.0.1 shipped is caught', () => {
        const shipped = {
            name: 'quote_generation_701',
            nodes: [
                { id: 'notify_owner', type: 'create_record' },
                { id: 'result', type: 'screen' },
                { id: 'result_partial', type: 'screen' },
            ],
            edges: [
                { id: 'e6', source: 'notify_owner', target: 'result', type: 'conditional' },
                { id: 'e16', source: 'notify_owner', target: 'result_partial', type: 'conditional' },
            ],
        };
        expect(offenders(shipped)).toHaveLength(2);
    });
});
