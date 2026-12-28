// drawingProgram.ts: one random straight-line C program per seed, a list for an
// even seed and a tree for an odd one. Every numbered rule of the contract is
// checked at every line of seeds 0 to 499 (and 9990 to 9999) with the kit's own
// reader of the C text (drawingTestKit.mjs, independent of drawingHeap.ts), and
// the coverage shares over seeds 0 to 199. A failure names the seed, the line
// and the C text around it.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { around, danglingIn, expectCall, kitHeap, load, readProgram, runProgram, show } from './drawingTestKit.mjs';

const { DRAWING_SEEDS, drawingSource, isDrawingSource } = await load('./drawingProgram.ts');

const range = (from, to) => Array.from({ length: to - from }, (_, i) => from + i);
const RULE_SEEDS = [...range(0, 500), ...range(9990, 10000)];
const COVERAGE_SEEDS = range(0, 200);

const cache = new Map();
/** The text of `seed`, read and run by the kit; cached. */
function programOf(seed) {
  if (!cache.has(seed)) {
    const text = drawingSource(seed);
    assert.equal(typeof text, 'string', `drawingSource(${seed}) should be a string; got ${show(text)}`);
    const read = readProgram(text);
    cache.set(seed, { text, read, run: runProgram(read.problems.length > 0 ? [] : read.statements, read.fields) });
  }
  return cache.get(seed);
}
const at = (seed, line) => `drawingSource(${seed}), line ${line}:\n${around(programOf(seed).text, line)}\n`;

/** The line a world index stands for: before statement k, or the return after the last. */
const lineOfState = ({ read }, k) => (k < read.statements.length ? read.statements[k].line : read.returnLine);
/** For one field: the id each live node points at, when that node is live. */
const arrows = (heap, field) => {
  const live = new Set(heap.nodes.map((n) => n.id));
  return heap.nodes.filter((n) => live.has(n.links[field])).map((n) => [n.id, n.links[field]]);
};
const comparable = (world) => show({ nodes: world.nodes.map(({ id, value, links }) => ({ id, value, links })), vars: world.vars });

describe('DRAWING_SEEDS and the form of every program', () => {
  it('there are 10000 seeds, 0 to 9999', () => {
    assert.equal(DRAWING_SEEDS, 10000, `DRAWING_SEEDS should be 10000 (seeds are integers 0..9999); got ${show(DRAWING_SEEDS)}`);
  });
  it('each program has the contract\'s form: its seed line, the include, struct node, then main of known statements', () => {
    for (const seed of RULE_SEEDS) {
      const { text, read } = programOf(seed);
      assert.ok(text.startsWith(`// drawing ${seed}\n`), `drawingSource(${seed}) should start with the line "// drawing ${seed}"; got ${show(text.slice(0, 40))}`);
      assert.deepEqual(read.problems, [], `drawingSource(${seed}) should keep the contract's form, read by the kit; problems ${show(read.problems)}\n${text}`);
    }
  });
  it('the same seed gives the same text, whatever was generated in between', () => {
    for (const seed of [0, 1, 2, 77, 498, 9999]) {
      const first = drawingSource(seed);
      drawingSource(seed + (seed === 9999 ? -1 : 1));
      assert.equal(drawingSource(seed), first, `drawingSource(${seed}) should be deterministic: a second call after another seed should give the same text`);
    }
  });
  it('seeds give different programs: at least 190 of seeds 0 to 199 have bodies of their own', () => {
    const bodies = new Set(COVERAGE_SEEDS.map((seed) => programOf(seed).text.split('\n').slice(1).join('\n')));
    assert.ok(bodies.size >= 190, `drawingSource should be random per seed: the texts of seeds 0..199 without their first line should be nearly all different (>= 190 distinct); got ${bodies.size}`);
  });
});

describe('the rules, at every line of every seed', () => {
  it('1. values are -99 to 999 and never 0', () => {
    for (const seed of RULE_SEEDS) {
      for (const { line, op } of programOf(seed).read.statements) {
        if (op.kind !== 'value') continue;
        assert.ok(op.value >= -99 && op.value <= 999 && op.value !== 0, `${at(seed, line)}rule 1: a value should be -99 to 999 and not 0 (B34 draws 0 as ??, B41 cuts 4 digits); got ${op.value}`);
      }
    }
  });
  it('2. following one field never goes round in a circle', () => {
    for (const seed of RULE_SEEDS) {
      const program = programOf(seed);
      program.run.states.forEach((world, k) => {
        const heap = kitHeap(world);
        for (const field of program.read.fields) {
          const next = new Map(arrows(heap, field));
          for (const start of next.keys()) {
            const seen = new Set();
            for (let id = start; next.has(id); id = next.get(id)) {
              assert.ok(!seen.has(id), `${at(seed, lineOfState(program, k))}rule 2: following ${field} from node #${start} should end, but node #${id} comes round again; heap ${show(heap)}`);
              seen.add(id);
            }
          }
        }
      });
    }
  });
  it('3. the variables on a freed node are set to NULL on the next lines', () => {
    for (const seed of RULE_SEEDS) {
      const program = programOf(seed);
      const { statements } = program.read;
      statements.forEach(({ line, op }, k) => {
        if (op.kind !== 'free') return;
        const before = program.run.states[k];
        const freed = before.vars.find((v) => v.name === op.x).at;
        const names = before.vars.filter((v) => v.at === freed).map((v) => v.name).sort();
        const next = statements.slice(k + 1, k + 1 + names.length);
        const nulled = next.filter((s) => s.op.kind === 'null').map((s) => s.op.x).sort();
        assert.deepEqual(nulled, names, `${at(seed, line)}rule 3: the ${names.length} lines right after free should set ${show(names)}, every variable on node #${freed}, to NULL, before anything else; they are ${show(next.map((s) => s.code))}`);
      });
    }
  });
  it('4a. nothing is allocated while a live node points at a freed one', () => {
    for (const seed of RULE_SEEDS) {
      const { read, run } = programOf(seed);
      read.statements.forEach(({ line, op }, k) => {
        if (!op.alloc) return;
        const dangling = danglingIn(run.states[k]).map((n) => n.id);
        assert.deepEqual(dangling, [], `${at(seed, line)}rule 4a: the new node may take the freed one's address, so nodes ${show(dangling)} could point at it, which the text can't tell`);
      });
    }
  });
  it('4b. the value and every field of a malloc after a free are set on the next lines', () => {
    for (const seed of RULE_SEEDS) {
      const { read, run } = programOf(seed);
      read.statements.forEach(({ line, op }, k) => {
        if (op.alloc !== 'malloc' || !run.states[k].freed) return;
        const next = read.statements.slice(k + 1, k + 2 + read.fields.length);
        const set = next.filter((s) => s.op.x === op.x).map((s) => (s.op.kind === 'value' ? 'value' : s.op.field));
        assert.deepEqual(set, ['value', ...read.fields], `${at(seed, line)}rule 4b: this malloc may hand out freed memory with leftovers nobody can foretell, so the next lines should set ${op.x}'s value and then ${show(read.fields)}; they are ${show(next.map((s) => s.code))}`);
      });
    }
  });
  it('4c. no malloc after a free while two nodes point at one', () => {
    for (const seed of RULE_SEEDS) {
      const { read, run } = programOf(seed);
      read.statements.forEach(({ line, op }, k) => {
        if (op.alloc !== 'malloc' || !run.states[k].freed) return;
        for (const field of read.fields) {
          const targets = arrows(kitHeap(run.states[k]), field).map(([, to]) => to);
          const doubled = targets.filter((to, i) => targets.indexOf(to) !== i);
          assert.deepEqual(doubled, [], `${at(seed, line)}rule 4c: a leftover ${field} may point at a live node too, which would break rule 5 (B40); two nodes already point at ${show(doubled)}`);
        }
      });
    }
  });
  it('5. per field at most two nodes point at one node, and only one node is pointed at by two', () => {
    for (const seed of RULE_SEEDS) {
      const program = programOf(seed);
      program.run.states.forEach((world, k) => {
        const heap = kitHeap(world);
        for (const field of program.read.fields) {
          const counts = new Map();
          for (const [, to] of arrows(heap, field)) counts.set(to, (counts.get(to) ?? 0) + 1);
          const many = [...counts].filter(([, count]) => count >= 2);
          const ok = many.length <= 1 && many.every(([, count]) => count === 2);
          assert.ok(ok, `${at(seed, lineOfState(program, k))}rule 5: along ${field}, nodes pointed at by more than one (node, count) should be at most one, by two (B40); got ${show(many)}; heap ${show(heap)}`);
        }
      });
    }
  });
  it('6. at most 6 live nodes, and 16 to 34 statements', () => {
    for (const seed of RULE_SEEDS) {
      const program = programOf(seed);
      const count = program.read.statements.length;
      assert.ok(count >= 16 && count <= 34, `drawingSource(${seed}) rule 6: main should have 16 to 34 statements before the return; got ${count}\n${program.text}`);
      program.run.states.forEach((world, k) => {
        assert.ok(world.nodes.length <= 6, `${at(seed, lineOfState(program, k))}rule 6: at most 6 nodes should be live; got ${world.nodes.length}`);
      });
    }
  });
  it('7. nothing NULL, freed or undeclared is dereferenced, freed or copied; a variable is declared once', () => {
    for (const seed of RULE_SEEDS) {
      const program = programOf(seed);
      program.run.faults.forEach((fault, k) => {
        const { line } = program.read.statements[k];
        assert.equal(fault, null, `${at(seed, line)}rule 7: this statement ${fault}`);
      });
    }
  });
  it('8. every statement changes something, except a first x->f = NULL on a node', () => {
    for (const seed of RULE_SEEDS) {
      const program = programOf(seed);
      program.read.statements.forEach(({ line, op }, k) => {
        const before = program.run.states[k];
        if (comparable(before) !== comparable(program.run.states[k + 1])) return;
        const node = op.kind === 'linkNull' ? before.nodes.find((n) => n.id === before.vars.find((v) => v.name === op.x)?.at) : null;
        const first = node && !node.set.includes(op.field);
        assert.ok(first, `${at(seed, line)}rule 8: this statement leaves the heap and every variable as they were${op.kind === 'linkNull' ? `, and ${op.field} of node #${node?.id} was set before` : ''}`);
      });
    }
  });
});

describe('coverage over seeds 0 to 199: each kind of program is at least 30%', () => {
  /** What one program does at some line (for a tree, along either field). */
  function traits(seed) {
    const program = programOf(seed);
    const kinds = program.read.statements.map((s) => s.op);
    const firstFree = kinds.findIndex((op) => op.kind === 'free');
    const found = {
      freesANode: firstFree >= 0,
      allocatesAfterAFree: firstFree >= 0 && kinds.slice(firstFree).some((op) => op.alloc),
      pointsAtAFreedNode: program.run.states.some((world) => danglingIn(world).length > 0),
      mallocsAfterAFree: firstFree >= 0 && kinds.slice(firstFree).some((op) => op.alloc === 'malloc'),
      chainOf3: false, threeGroups: false, twoOnOneNode: false, twoVariablesOnOneNode: false, nodeWithoutVariable: false,
    };
    for (const world of program.run.states) {
      const heap = kitHeap(world);
      const named = new Set(heap.pointers.map((p) => p.at));
      found.twoVariablesOnOneNode ||= named.size < heap.pointers.length;
      found.nodeWithoutVariable ||= heap.nodes.some((n) => !named.has(n.id));
      for (const field of program.read.fields) {
        const pairs = arrows(heap, field);
        const next = new Map(pairs);
        const length = (id) => (next.has(id) ? 1 + length(next.get(id)) : 1);
        found.chainOf3 ||= heap.nodes.some((n) => length(n.id) >= 3);
        found.threeGroups ||= heap.nodes.length - pairs.length >= 3;
        found.twoOnOneNode ||= new Set(pairs.map(([, to]) => to)).size < pairs.length;
      }
    }
    return found;
  }
  it('each trait is found in at least 60 of the 200 programs', () => {
    const counts = {};
    for (const seed of COVERAGE_SEEDS) {
      for (const [trait, has] of Object.entries(traits(seed))) counts[trait] = (counts[trait] ?? 0) + (has ? 1 : 0);
    }
    const low = Object.entries(counts).filter(([, count]) => count < 60);
    assert.deepEqual(low, [], `each of these should hold at some line in at least 30% (60) of seeds 0..199 (groups: nodes whose field points at no live node; chains and shares along one field): counts ${show(counts)}`);
  });
});

describe('programs are mostly linked: a drawing without edges checks little', () => {
  it('over seeds 0 to 199, 40% of the lines have 2 edges or more, and 20% have 3 or more', () => {
    const edges = COVERAGE_SEEDS.flatMap((seed) => {
      const { read, run } = programOf(seed);
      return run.states.flatMap((world) => read.fields.map((field) => arrows(kitHeap(world), field).length));
    });
    const share = (least) => edges.filter((count) => count >= least).length / edges.length;
    for (const [least, wanted] of [[2, 0.4], [3, 0.2]]) {
      assert.ok(share(least) >= wanted, `drawingSource, seeds 0..199, every line along every field: ${least} or more nodes pointing at a node should hold for at least ${wanted * 100}% of ${edges.length} drawings; got ${(share(least) * 100).toFixed(1)}%`);
    }
  });
});

describe('programs change values already drawn, as a value drawn once and never again would hide a stale one', () => {
  it('over seeds 0 to 199, 70% of the programs change a set value of a live node', () => {
    const changes = COVERAGE_SEEDS.filter((seed) => {
      const { states } = programOf(seed).run;
      return states.some((world, i) => i > 0 && kitHeap(world).nodes.some((node) => {
        const before = kitHeap(states[i - 1]).nodes.find((n) => n.id === node.id);
        return before?.value && before.value !== node.value;
      }));
    });
    const share = changes.length / COVERAGE_SEEDS.length;
    assert.ok(share >= 0.7, `drawingSource, seeds 0..199: at least 70% should give a live node with a value (not 0) another value; got ${(share * 100).toFixed(1)}%`);
  });
});

describe('isDrawingSource', () => {
  const is = (text, expected, why) => expectCall('isDrawingSource', isDrawingSource, [text], expected, why);
  const lines = (seed) => drawingSource(seed).split('\n');
  it('true for every generated text', () => {
    for (const seed of RULE_SEEDS) {
      assert.equal(isDrawingSource(programOf(seed).text), true, `isDrawingSource(drawingSource(${seed})) should be true: the text is the program of the seed its first line names`);
    }
  });
  it('false for an edited text', () => {
    const text = drawingSource(4);
    const valueLine = lines(4).findIndex((l) => /->value = -?\d+;$/.test(l));
    const edits = [
      ['a value changed', lines(4).map((l, i) => (i === valueLine ? l.replace(/= (-?\d+);$/, (_, n) => `= ${n === '1' ? 2 : 1};`) : l)).join('\n')],
      ['a space added at the end of line 5', lines(4).map((l, i) => (i === 4 ? `${l} ` : l)).join('\n')],
      ['a statement added before the return', text.replace('    return 0;', '    struct node *f = calloc(1, sizeof(struct node));\n    return 0;')],
      ['the return removed', text.replace('    return 0;\n', '')],
      ['text appended', `${text}\n// more\n`],
      ['CRLF line ends', text.replaceAll('\n', '\r\n')],
      ['the first statement removed', lines(4).filter((_, i) => i !== lines(4).indexOf('int main(void) {') + 1).join('\n')],
    ];
    for (const [what, edited] of edits) {
      assert.notEqual(edited, text, `test setup: the edit "${what}" should change seed 4's text`);
      is(edited, false, `drawingSource(4) with ${what} is no longer the program of seed 4`);
    }
  });
  it('false for another seed\'s body, or a seed out of range', () => {
    const bodyOf = (seed) => lines(seed).slice(1).join('\n');
    is(`// drawing 6\n${bodyOf(4)}`, false, 'the body of seed 4 under the line of seed 6 (both lists)');
    is(`// drawing 3\n${bodyOf(1)}`, false, 'the body of seed 1 under the line of seed 3 (both trees)');
    for (const line of ['// drawing 10000', '// drawing -4', '// drawing 04', '// drawing 4.0', '// drawing', '//drawing 4', '// Drawing 4']) {
      is(`${line}\n${bodyOf(4)}`, false, `the first line ${show(line)} names no seed 0..9999 in the contract's form`);
    }
  });
  it('false for plain programs and other text', () => {
    const folder = new URL('../../e2e/programs/', import.meta.url);
    for (const name of readdirSync(folder).filter((n) => n.endsWith('.c'))) is(readFileSync(new URL(name, folder), 'utf8'), false, `e2e/programs/${name} is not generated`);
    is(readFileSync(new URL('./annotate.c', import.meta.url), 'utf8'), false, 'annotate.c is not generated');
    for (const text of ['', '\n', '// drawing 4', '// drawing 4\n']) is(text, false, 'no program at all');
  });
});
