// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check_inputs, calculate, table, summary_text, TEXT_FIELDS } from '../app/app.js';
import { build_document, select_points, rich_text, MAX_ROWS,
         is_flexure } from '../app/result_document.js';
import { figure } from '../app/draw.js';
import { plot_colors } from '../app/theme.js';
import { sia262 } from '../app/norms/sia262.js';
import { en1992 } from '../app/norms/en1992.js';
import { translator, side_text } from '../app/i18n.js';

const NAMES = { '+': 'innen', '-': 'aussen' };
const FIELDS = { project: 'A_b 12.9', part: '', author: '', remark: '' };
const SIA = { h_: '0.30', a_sp: '5.65', c_p: '0.05', a_sn: '5.65', c_n: '0.05',
              f_ck: '30', gamma_c: '1.5', f_yk: '500', gamma_s: '1.15',
              d_max: '32', eta_t: '1.0', level: 'level1' };
const EN = { h_: '0.30', a_sp: '5.65', c_p: '0.05', a_sn: '2', c_n: '0.06',
             f_ck: '30', gamma_c: '1.5', alpha_cc: '1.0',
             c_rd_c_gamma: '0.18', k_1: '0.15' };

/**
 * @param {Object<string, any>} values
 * @param {any} norm
 * @param {number[][]} points  n, m, v
 * @param {string} [lang]
 */
function run(values, norm, points, lang = 'de') {
    /** @type {Object<string, any>} */
    const raw = { eta_t: '', level: '', curtailed: false, plaxis: true };
    for (const field of TEXT_FIELDS) {
        raw[field] = '';
    }
    const { params, messages } = check_inputs(
        /** @type {any} */ ({ ...raw, ...values }), norm);
    assert.deepEqual(messages, []);
    const result = calculate(params, norm, {
        n: points.map(p => p[0]), m: points.map(p => p[1]),
        v: points.map(p => p[2]), rows: points.map((_, i) => i + 2) });
    const t = translator(lang);
    const doc = build_document({
        norm, params, result, t, names: NAMES, fields: FIELDS, date: '1.1.2027',
        info: { name: 'x.csv', count: points.length, plaxis: true },
        example: false, validation: 'validation.note' });
    return { params, result, doc, t };
}

/**
 * @param {string} text
 * @returns {number}
 */
const number = (text) => Number(text.replace(',', '.'));

test('document: same values as the table, both norms and languages', () => {
    for (const lang of ['de', 'en']) {
        for (const [values, norm] of /** @type {[any, any][]} */ (
            [[SIA, sia262], [EN, en1992]])) {
            const { doc, result, t } = run(values, norm,
                                           [[300, 10, 50], [300, -10, 500]], lang);
            const shown = table(result.points, norm, t,
                                norm === sia262 ? 'level1' : null, NAMES);
            const column = shown.head_keys.indexOf('table.utilization');
            assert.deepEqual(doc.table.rows.map(r => r[r.length - 2]),
                             shown.rows.map(r => r[column]));
            assert.ok(doc.table.rows.every(r => r.length === doc.table.head.length));
            assert.ok(!doc.table.head.includes(t('table.d')));
        }
    }
});

test('document: bending exceeded is never «fulfilled», also with small eta', () => {
    const { doc, t } = run(SIA, sia262, [[0, 100, 10]]);
    assert.equal(doc.verdict.shear.ok, true);
    assert.equal(doc.verdict.bending.ok, false);
    assert.equal(doc.verdict.overall.ok, false);
    assert.ok(doc.verdict.notes.includes(t('doc.verdict.level1', { count: 1 })));
});

test('document: level 1 with m_d > m_Rd shows Gl. (41) and counts eta > 1 (O5)', () => {
    const { doc, result, t } = run(SIA, sia262, [[0, 100, 900], [300, 10, 50]]);
    assert.ok(doc.governing !== null);
    const eps = doc.governing.lines.find(l => l.startsWith('ε_v ='));
    assert.ok(eps !== undefined);
    assert.ok(eps.includes('1,5 · ') && eps.includes('(41)') && !eps.includes('(38)'));
    assert.equal(doc.verdict.shear.ok, false);
    assert.equal(doc.verdict.shear.text, t('doc.verdict.shear', {
        ok: 1, total: 2, exceeded: 1, unchecked: 0 }));
    assert.ok(summary_text(result.points, t).includes(t('summary.exceeded', { count: 1 })));
    assert.ok(summary_text(result.points, t).includes(t('summary.flexure', { count: 1 })));
    assert.equal(table(result.points, sia262, t, 'level1').marks[0], 'outside');
});

test('document: all fulfilled', () => {
    const { doc } = run(SIA, sia262, [[300, 10, 50]]);
    assert.equal(doc.verdict.overall.ok, true);
    assert.deepEqual(doc.verdict.notes, []);
});

test('document: EN says that bending is not checked', () => {
    const { doc, t } = run(EN, en1992, [[300, 10, 50]]);
    assert.equal(doc.verdict.bending.ok, null);
    assert.equal(doc.verdict.bending.text, t('doc.verdict.bending_none'));
});

test('document: level 2, no point with a shear utilization', () => {
    const { doc } = run({ ...SIA, level: 'level2' }, sia262, [[0, 100, 10]]);
    assert.equal(doc.governing, null);
    assert.equal(doc.verdict.shear.ok, false);
    assert.equal(doc.verdict.overall.ok, false);
});

test('document: no reinforcement on the tension side is not fulfilled', () => {
    const { doc } = run({ ...EN, a_sp: '0' }, en1992, [[300, 10, 50]]);
    assert.equal(doc.governing, null);
    assert.equal(doc.verdict.overall.ok, false);
});

test('document: V_Rd,c = 0 in tension gives eta = infinity', () => {
    const { doc } = run(EN, en1992, [[-5000, 10, 50]]);
    assert.ok(doc.governing !== null);
    assert.ok(doc.governing.lines.some(line => line.includes('∞')));
    assert.ok(!JSON.stringify(doc).includes('NaN'));
});

test('document SIA: the numbers of the formulas give the shown result', () => {
    for (const level of ['level1', 'level2', 'plastic']) {
        for (const curtailed of [false, true]) {
            const { doc, result } = run({ ...SIA, level, curtailed, d_vp: '0.2' },
                                        sia262, [[300, 40, 120]]);
            assert.ok(doc.governing !== null);
            const line = doc.governing.lines.find(l => l.startsWith('v_Rd ='));
            assert.ok(line !== undefined);
            const [a, b, c] = line.split(' = ')[2].split(' · ').map(number);
            assert.ok(Math.abs(a * b * c - Number(result.points[0].v_rd)) < 0.05, line);
            const eps = doc.governing.lines.find(l => l.startsWith('ε_v ='));
            assert.ok(eps !== undefined);
            let product = 1;
            for (const factor of eps.split(' = ')[2].split(' · ')) {
                const [f, e] = factor.split(' / ').map(number);
                product *= (e === undefined) ? f : f / e;
            }
            assert.ok(Math.abs(product - Number(result.points[0].sia?.eps_v)) < 1e-6, eps);
        }
    }
});

test('document EN: the numbers of the formulas give the shown result', () => {
    for (const n of [300, 5000, -200]) {
        const { doc, result } = run(EN, en1992, [[n, 10, 50]]);
        assert.ok(doc.governing !== null);
        const line = doc.governing.lines.find(l => l.startsWith('V_Rd,c ='));
        assert.ok(line !== undefined);
        const inside = /max\{([^}]+)\}/.exec(line);
        assert.ok(inside !== null);
        const stress = Math.max(...inside[1].split('; ').map(number));
        assert.ok(Math.abs(stress * 250 - Number(result.points[0].v_rd)) < 0.05, line);
    }
});

test('select_points: all up to the limit, then the largest eta and every bad point', () => {
    const many = Array.from({ length: 80 }, (_, i) => [300, 10, i]);
    many[0] = [0, 100, 0];                    // bending exceeded, eta = 0
    const { doc, result } = run(SIA, sia262, many);
    const points = select_points(result.points);
    assert.equal(points.length, MAX_ROWS + 1);
    assert.equal(points[0].nr, 1);
    assert.ok(is_flexure(points[0]));
    assert.equal(points[points.length - 1].nr, 80);
    assert.equal(doc.table.rows.length, MAX_ROWS + 1);
    assert.notEqual(doc.table.note, '');
    assert.equal(select_points(result.points.slice(0, MAX_ROWS)).length, MAX_ROWS);
});

test('hints become footnotes, each one once', () => {
    const { doc } = run(SIA, sia262, [[0, 100, 900], [0, 100, 900]]);
    assert.equal(doc.table.footnotes.length, 3);
    assert.equal(doc.table.rows[0][doc.table.rows[0].length - 1], 'a, b, c');
});

test('what the user typed is not changed', () => {
    const { doc } = run(SIA, sia262, [[300, 10, 50]]);
    assert.ok(doc.meta.some(([, value]) => value === 'A_b 12.9'));
});

test('rich_text: indices of symbols only', () => {
    assert.deepEqual(rich_text('V_Rd,c = k_d, x'),
                     ['V', { sub: 'Rd,c' }, ' = k', { sub: 'd' }, ', x']);
    assert.deepEqual(rich_text('loads_abc.csv'), ['loads_abc.csv']);
    assert.deepEqual(rich_text('√f_ck'), ['√f', { sub: 'ck' }]);
});

test('names of the sides in the table and the curves, also without names', () => {
    const t = translator('de');
    assert.equal(side_text('-', t, NAMES), 'aussen (M\u00a0<\u00a00)');
    assert.equal(side_text('-', t), 'Zug bei M < 0');
    assert.equal(side_text('+', t, { '+': ' ', '-': 'x' }), 'Zug bei M > 0');
    const { result } = run({ ...SIA, c_n: '0.06' }, sia262, [[300, 10, 50]]);
    const fig = figure(result, sia262, t, plot_colors('light'), { names: NAMES });
    assert.ok(/** @type {any} */ (fig.data[0]).name.includes('innen'));
});

test('diagram of the document: numbers only where asked for', () => {
    const { result, doc, t } = run(SIA, sia262,
                                   [[300, 10, 50], [0, 100, 10], [300, 10, 900]]);
    const colors = plot_colors('light');
    assert.equal(figure(result, sia262, t, colors).layout.annotations, undefined);
    assert.deepEqual(doc.labels, [{ nr: 3, text: '3' }, { nr: 2, text: '2*' }]);
    const fig = figure(result, sia262, t, colors, { labels: doc.labels });
    assert.deepEqual(fig.layout.annotations.map((/** @type {any} */ a) => a.text),
                     ['3', '2*']);
});
