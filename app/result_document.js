// @ts-check
/*
Content of the result document (print view), as data without the page.
print_doc.js writes it into the page. Nothing is calculated anew here:
the values are those of check.js, the rows those of the table in app.js.
Decisions: docs/ERGEBNISDOKUMENT.md.
*/

import { table, hints, utilization_text } from './app.js';
import { depth, is_exceeded, max_utilization } from './check.js';
import { B_W } from './shear/en1992.js';
import { sia262 } from './norms/sia262.js';
import { side_text } from './i18n.js';

/** @typedef {import('./app.js').Params} Params */
/** @typedef {import('./app.js').Result} Result */
/** @typedef {import('./app.js').LoadsInfo} LoadsInfo */
/** @typedef {import('./check.js').PointResult} PointResult */
/** @typedef {import('./check.js').SideKey} SideKey */
/** @typedef {import('./norms/en1992.js').Norm} Norm */
/** @typedef {import('./i18n.js').Translator} Translator */
/** @typedef {import('./i18n.js').SideNames} SideNames */

/** Up to this number of load points all of them are in the document. */
export const MAX_ROWS = 50;
/** Largest number of points with a number in the diagram. */
export const MAX_LABELS = 25;

/**
 * Optional texts of the user, written as they are.
 * @typedef {Object} DocumentFields
 * @property {string} project
 * @property {string} part
 * @property {string} author
 * @property {string} remark
 */

/**
 * ok = null: not checked.
 * @typedef {{ok: boolean | null, text: string}} Verdict
 */

/**
 * @typedef {Object} ResultDocument
 * @property {string} title
 * @property {string} example  note for example values, '' if none
 * @property {[string, string][]} meta  label, value (texts of the user)
 * @property {{overall: Verdict, shear: Verdict, bending: Verdict,
 *             notes: string[]}} verdict
 * @property {[string, string][]} inputs  label, value
 * @property {string[]} basis
 * @property {string} caption  of the diagram
 * @property {{nr: number, text: string}[]} labels  points with a number in
 *     the diagram
 * @property {{head: string[], rows: string[][], marks: string[],
 *             footnotes: string[], note: string}} table
 * @property {{title: string, lines: string[]} | null} governing  null: no
 *     point has a shear utilization
 * @property {string[]} limits
 * @property {string} validation
 */

/**
 * SIA: m_d > m_Rd, or m_Rd not defined, on a side with reinforcement.
 * @param {PointResult} p
 * @returns {boolean}
 */
export function is_flexure(p) {
    return p.sia !== null && p.sia.flexure && p.state !== 'no_reinforcement';
}

/**
 * Order: larger utilization first, then the order of the file.
 * @param {PointResult} a
 * @param {PointResult} b
 * @returns {number}
 */
function by_utilization(a, b) {
    const u_a = a.utilization ?? Infinity;
    const u_b = b.utilization ?? Infinity;
    if (u_a === u_b) {
        return a.nr - b.nr;
    }
    return (u_a > u_b) ? -1 : 1;
}

/**
 * Points of the table of the document, in the order of the file: all up
 * to MAX_ROWS; with more the MAX_ROWS largest utilizations and every
 * point with exceeded bending or without a shear check.
 * @param {PointResult[]} points
 * @returns {PointResult[]}
 */
export function select_points(points) {
    if (points.length <= MAX_ROWS) {
        return points;
    }
    /** @type {(p: PointResult) => boolean} */
    const always = (p) => is_flexure(p) || p.utilization === null;
    const others = points.filter(p => !always(p)).sort(by_utilization);
    return points.filter(always).concat(others.slice(0, MAX_ROWS))
        .sort((a, b) => a.nr - b.nr);
}

/**
 * Text with the indices of symbols (V_Rd,c, k_d) as separate runs. Only
 * what follows a single letter is an index; other '_' (file names) stay.
 * @param {string} text
 * @returns {(string | {sub: string})[]}
 */
export function rich_text(text) {
    /** @type {(string | {sub: string})[]} */
    const runs = [];
    let end = 0;
    for (const match of text.matchAll(
        /(?<![\p{L}\p{N}_])\p{L}_([A-Za-z0-9]+(?:,[a-z]+(?![\p{L}\p{N}]))?)/gu)) {
        runs.push(text.slice(end, match.index) + match[0][0], { sub: match[1] });
        end = match.index + match[0].length;
    }
    if (end < text.length || runs.length === 0) {
        runs.push(text.slice(end));
    }
    return runs;
}

/**
 * Shear and bending are counted separately; «fulfilled» needs both.
 * @param {Result} result
 * @param {Translator} t
 * @returns {ResultDocument['verdict']}
 */
function build_verdict(result, t) {
    const points = result.points;
    const total = points.length;
    const exceeded = points.filter(is_exceeded).length;
    const unchecked = points.filter(p => p.utilization === null).length;
    const shear_ok = exceeded === 0 && unchecked === 0;
    /** @type {Verdict} */
    const shear = { ok: shear_ok, text: t('doc.verdict.shear', {
        ok: total - exceeded - unchecked, total: total, exceeded: exceeded,
        unchecked: unchecked }) };
    if (result.sia === null) {
        return {
            overall: { ok: shear_ok, text: t(shear_ok ? 'doc.verdict.shear_ok' :
                                                        'doc.verdict.shear_failed') },
            shear: shear,
            bending: { ok: null, text: t('doc.verdict.bending_none') },
            notes: [],
        };
    }
    const flexure = points.filter(is_flexure).length;
    const missing = points.filter(p => p.state === 'no_reinforcement').length;
    const bending_ok = flexure === 0 && missing === 0;
    const ok = shear_ok && bending_ok;
    const notes = [];
    if (result.sia.section.level === 'level1' && flexure > 0) {
        // these points are calculated with Gl. (41) (O5)
        notes.push(t('doc.verdict.level1', { count: flexure }));
    }
    return {
        overall: { ok: ok, text: t(ok ? 'doc.verdict.ok' : 'doc.verdict.failed') },
        shear: shear,
        bending: { ok: bending_ok, text: t('doc.verdict.bending', {
            ok: total - flexure - missing, total: total, exceeded: flexure,
            missing: missing }) },
        notes: notes,
    };
}

/**
 * All inputs of the calculation.
 * @param {Params} params
 * @param {boolean} is_sia
 * @param {Translator} t
 * @param {SideNames} names
 * @returns {[string, string][]}
 */
function build_inputs(params, is_sia, t, names) {
    /** @type {[string, string][]} */
    const rows = [['h [m]', t.num(params.h_)], ['b [mm]', t.num(B_W)]];
    for (const key of /** @type {SideKey[]} */ (['+', '-'])) {
        const side = params.sides[key];
        const parts = [`${is_sia ? 'A_s' : 'A_sl'} = ${t.num(side.a_s)} cm²/m`,
                       `c = ${t.num(side.c)} m`,
                       `d = ${t.fmt(depth(params.h_, side), 3)} m`];
        if (is_sia) {
            parts.push(`d_v = ${t.fmt(side.d_v, 3)} m`);
        }
        rows.push([side_text(key, t, names), parts.join('; ')]);
    }
    rows.push(['f_ck [N/mm²]', t.num(params.f_ck)], ['γ_c', t.num(params.gamma_c)]);
    if (is_sia) {
        rows.push(['f_sk [N/mm²]', t.num(params.f_yk)], ['γ_s', t.num(params.gamma_s)],
                  ['D_max [mm]', t.num(params.d_max)], ['η_t', t.num(params.eta_t)],
                  [t('eps_v.legend'), t('level.' + params.level)],
                  [t('doc.curtailed'), t(params.curtailed ? 'doc.yes' : 'doc.no')]);
    } else {
        rows.push(['α_cc', t.num(params.alpha_cc)],
                  ['C_Rd,c · γ_c', t.num(params.c_rd_c_gamma)],
                  ['k_1', t.num(params.k_1)]);
    }
    return rows;
}

/**
 * Length in mm without the rounding errors of h - c.
 * @param {number} metres
 * @param {Translator} t
 * @returns {string}
 */
const mm = (metres, t) => t.num(Number((metres * 1000).toFixed(1)));

/**
 * SIA: the calculation of one point with its numbers.
 * @param {PointResult} p
 * @param {import('./app.js').SiaInfo} info
 * @param {Translator} t
 * @param {SideNames} names
 * @returns {string[]}
 */
function sia_lines(p, info, t, names) {
    const sia = /** @type {import('./check.js').SiaDetails} */ (p.sia);
    const s = info.section;
    const eq = t('doc.eq');
    const eps = /** @type {number} */ (sia.eps_v);
    const kd = /** @type {number} */ (sia.k_d);
    const resistance = t.fmt(/** @type {number} */ (p.v_rd), 1);

    const symbols = ['f_yd / E_s'];
    const numbers = [`${t.fmt(s.f_yd, 2)} / ${t.num(s.e_s)}`];
    if (sia.level === 'level2') {
        symbols.push('|m_d| / m_Rd');
        numbers.push(t.fmt(/** @type {number} */ (sia.m_ratio), 4));
    }
    // Gl. (41) and 4.3.3.2.4 each have the factor 1.5
    for (const used of [sia.level === 'plastic', s.curtailed]) {
        if (used) {
            symbols.unshift(t.fmt(1.5, 1));
            numbers.unshift(t.fmt(1.5, 1));
        }
    }
    const equation = { level1: '(38)', level2: '(39)', plastic: '(41)' }[sia.level] +
        (s.curtailed ? ', 4.3.3.2.4' : '');

    const lines = [`n_d = ${t.fmt(p.n, 1)} kN/m; m_d = ${t.fmt(p.m, 2)} kNm/m; ` +
                   `v_d = ${t.fmt(p.v, 1)} kN/m; ${side_text(p.side, t, names)}`];
    if (sia.m_rd !== null && sia.m_ratio !== null) {
        lines.push(`m_Rd = ${t.fmt(sia.m_rd, 2)} kNm/m; ` +
                   `|m_d| / m_Rd = ${t.fmt(sia.m_ratio, 3)}`);
    }
    lines.push(
        `ε_v = ${symbols.join(' · ')} = ${numbers.join(' · ')} = ` +
            `${t.fmt(eps * 1000, 3)} ‰ (${eq} ${equation})`,
        `k_d = 1 / (1 + ε_v · d · k_g) = 1 / (1 + ${t.fmt(eps, 6)} · ${mm(p.d, t)} · ` +
            `${t.fmt(info.k_g, 3)}) = ${t.fmt(kd, 5)} (${eq} (36))`,
        `v_Rd = k_d · τ_cd · d_v = ${t.fmt(kd, 5)} · ${t.fmt(info.tau_cd, 5)} · ` +
            `${mm(sia.d_v, t)} = ${resistance} kN/m (${eq} (35))`,
        `η = |v_d| / v_Rd = ${t.fmt(Math.abs(p.v), 1)} / ${resistance} = ` +
            utilization_text(p.utilization, t));
    return lines;
}

/**
 * EN: the calculation of one point with its numbers.
 * @param {PointResult} p
 * @param {import('./app.js').EnInfo} info
 * @param {Translator} t
 * @param {SideNames} names
 * @returns {string[]}
 */
function en_lines(p, info, t, names) {
    const en = /** @type {import('./check.js').EnDetails} */ (p.en);
    const s = info.section;
    const eq = t('doc.eq');
    const resistance = t.fmt(/** @type {number} */ (p.v_rd), 1);
    const sigma = t.fmt(en.sigma_cp, 4);
    const stress_a = s.c_rd_c * en.k * (100 * en.rho_l * s.f_ck) ** (1 / 3) +
        s.k_1 * en.sigma_cp;
    const stress_b = en.nu_min + s.k_1 * en.sigma_cp;
    return [
        `N_Ed = ${t.fmt(p.n, 1)} kN/m; M_Ed = ${t.fmt(p.m, 2)} kNm/m; ` +
            `V_Ed = ${t.fmt(p.v, 1)} kN/m; ${side_text(p.side, t, names)}`,
        `d = ${mm(p.d, t)} mm; k = min{1 + √(200 / d); 2} = ${t.fmt(en.k, 4)}`,
        `ρ_l = min{A_sl / (b_w · d); ${t.fmt(0.02, 2)}} = ${t.fmt(en.rho_l, 6)}`,
        `σ_cp = ${sigma} N/mm²` + (en.limited ? ` (${t('note.sigma_limited')})` :
                                                ' (N_Ed / A_c)'),
        `C_Rd,c · k · (100 · ρ_l · f_ck)^(1/3) + k_1 · σ_cp = ${t.fmt(s.c_rd_c, 4)} · ` +
            `${t.fmt(en.k, 4)} · (100 · ${t.fmt(en.rho_l, 6)} · ${t.num(s.f_ck)})^(1/3) + ` +
            `${t.num(s.k_1)} · (${sigma}) = ${t.fmt(stress_a, 4)} N/mm² (${eq} (6.2.a))`,
        `ν_min + k_1 · σ_cp = ${t.fmt(en.nu_min, 4)} + ${t.num(s.k_1)} · (${sigma}) = ` +
            `${t.fmt(stress_b, 4)} N/mm² (${eq} (6.2.b))`,
        `V_Rd,c = max{${t.fmt(stress_a, 4)}; ${t.fmt(stress_b, 4)}; 0} · b_w · d = ` +
            `${resistance} kN/m`,
        `η = |V_Ed| / V_Rd,c = ${t.fmt(Math.abs(p.v), 1)} / ${resistance} = ` +
            utilization_text(p.utilization, t),
    ];
}

/**
 * Table with the hints as footnotes; without d (constant, see the inputs).
 * @param {Norm} norm
 * @param {Result} result
 * @param {Translator} t
 * @param {SideNames} names
 * @returns {ResultDocument['table']}
 */
function build_table(norm, result, t, names) {
    const points = select_points(result.points);
    const total = result.points.length;
    const level = (result.sia === null) ? null : result.sia.section.level;
    const full = table(points, norm, t, level, names);
    const hint_column = full.head_keys.indexOf('table.hint');
    const d_column = full.head_keys.indexOf('table.d');
    /** @type {string[]} */
    const notes = [];
    /** @type {(note: string) => string} */
    const letter = (note) => String.fromCharCode(97 + notes.indexOf(note));
    const rows = full.rows.map(row => {
        const own = row[hint_column].split('; ').filter(note => note !== '');
        for (const note of own) {
            if (!notes.includes(note)) {
                notes.push(note);
            }
        }
        return row.map((text, i) => (i === hint_column) ? own.map(letter).join(', ') : text)
            .filter((_, i) => i !== d_column);
    });
    return {
        head: full.head.filter((_, i) => i !== d_column), rows: rows, marks: full.marks,
        footnotes: notes.map(note => `${letter(note)}: ${note}`),
        note: (points.length === total) ? '' :
            t('doc.table.selected', { shown: points.length, total: total, max: MAX_ROWS }),
    };
}

/**
 * @param {Object} input
 * @param {Norm} input.norm
 * @param {Params} input.params
 * @param {Result} input.result  with at least one load point
 * @param {LoadsInfo} input.info
 * @param {Translator} input.t
 * @param {SideNames} input.names
 * @param {DocumentFields} input.fields
 * @param {string} input.date
 * @param {boolean} input.example  the input is the example
 * @param {string} input.validation  key of the text
 * @returns {ResultDocument}
 */
export function build_document({ norm, params, result, info, t, names, fields, date,
                                 example, validation }) {
    const is_sia = norm === sia262;
    /** @type {[string, string][]} */
    const meta = [];
    for (const key of /** @type {const} */ (['project', 'part', 'author', 'remark'])) {
        if (fields[key].trim() !== '') {
            meta.push([t('doc.' + key), fields[key].trim()]);
        }
    }
    meta.push([t('doc.date'), date], [t('doc.norm'), t(norm.label)],
              [t('doc.loads'), t('doc.loads_value', { name: info.name, count: info.count })]);

    // points without m_Rd are not in the diagram
    const marked = result.points
        .filter(p => (is_exceeded(p) || is_flexure(p)) &&
                     (p.sia === null || p.sia.m_ratio !== null))
        .sort(by_utilization);
    const caption = [t(is_sia ? 'doc.caption_sia' : 'doc.caption_en')];
    if (marked.length > MAX_LABELS) {
        caption.push(t('doc.caption_limited', { max: MAX_LABELS, total: marked.length }));
    }

    const largest = max_utilization(result.points);
    const worst = result.points.find(p => p.utilization !== null &&
                                          p.utilization === largest);
    /** @type {string[]} */
    let lines = [];
    if (worst !== undefined) {
        if (result.sia !== null) {
            lines = sia_lines(worst, result.sia, t, names);
        } else if (result.en !== null) {
            lines = en_lines(worst, result.en, t, names);
        }
    }
    return {
        title: t('title'),
        example: example ? t('example.note') : '',
        meta: meta,
        verdict: build_verdict(result, t),
        inputs: build_inputs(params, is_sia, t, names),
        basis: hints(norm, result, info, t, names),
        caption: caption.join(' '),
        labels: marked.slice(0, MAX_LABELS)
            .map(p => ({ nr: p.nr, text: `${p.nr}${is_flexure(p) ? '*' : ''}` })),
        table: build_table(norm, result, t, names),
        governing: (worst === undefined) ? null :
            { title: t('doc.governing', { nr: worst.nr, row: worst.row }), lines: lines },
        limits: t(is_sia ? 'doc.limits_sia' : 'doc.limits_en').split('\n'),
        validation: t(validation),
    };
}
