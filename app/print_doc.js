// @ts-check
/*
Writes the result document into the print area of the page
(#print-doc). It is visible only when printing (style.css, @media
print); the browser prints it or saves it as PDF.
*/

import { rich_text } from './result_document.js';

/** @typedef {import('./result_document.js').ResultDocument} ResultDocument */
/** @typedef {import('./result_document.js').Verdict} Verdict */
/** @typedef {import('./i18n.js').Translator} Translator */

/**
 * @param {string} tag
 * @param {string} name  class, '' for none
 * @param {(Node | string)[]} children
 * @returns {HTMLElement}
 */
function make(tag, name, children) {
    const node = document.createElement(tag);
    if (name !== '') {
        node.className = name;
    }
    node.append(...children);
    return node;
}

/**
 * Text with the indices of the symbols as subscripts.
 * @param {string} text
 * @returns {(Node | string)[]}
 */
function rich(text) {
    return rich_text(text).map(run =>
        (typeof run === 'string') ? run : make('sub', '', [run.sub]));
}

/**
 * No line break inside «M > 0» and «(Druck +)».
 * @param {string} text
 * @returns {string}
 */
const keep = (text) => text.replace(/ ([<>]) 0/g, '\u00a0$1\u00a00')
    .replace(/ \+\)/g, '\u00a0+)');

/**
 * @param {string[]} texts
 * @returns {HTMLElement}
 */
function list(texts) {
    return make('ul', '', texts.map(text => make('li', '', rich(text))));
}

/**
 * @param {Verdict} verdict
 * @returns {HTMLElement}
 */
function verdict_line(verdict) {
    const name = (verdict.ok === null) ? '' : (verdict.ok ? 'pd-ok' : 'pd-bad');
    return make('p', name, rich(verdict.text));
}

/**
 * @param {HTMLElement} container  the print area
 * @param {ResultDocument} doc
 * @param {string} image  URL of the diagram
 * @param {Translator} t
 * @returns {Promise<void>}  when the diagram is ready to be printed
 */
export async function fill_print_document(container, doc, image, t) {
    const picture = document.createElement('img');
    picture.src = image;
    picture.alt = t('doc.diagram');

    const head = make('tr', '', doc.table.head.map(text => make('th', '', rich(keep(text)))));
    const body = doc.table.rows.map((row, i) =>
        make('tr', doc.table.marks[i], row.map(text => make('td', '', [keep(text)]))));

    /**
     * @param {string} key
     * @param {(Node | string)[]} children
     * @returns {HTMLElement}
     */
    const section = (key, children) =>
        make('section', '', [make('h2', '', [t(key)]), ...children]);

    const parts = [
        make('h1', '', [doc.title]),
        // texts of the user: as they are, no indices
        make('table', 'pd-kv', doc.meta.map(([label, value]) =>
            make('tr', '', [make('th', '', [label]), make('td', '', [value])]))),
    ];
    if (doc.example !== '') {
        parts.push(make('p', 'pd-bad', [doc.example]));
    }
    parts.push(
        section('doc.result', [
            verdict_line(doc.verdict.overall),
            verdict_line(doc.verdict.shear),
            verdict_line(doc.verdict.bending),
            ...doc.verdict.notes.map(text => make('p', 'pd-bad', rich(text))),
        ]),
        section('doc.inputs', [
            make('table', 'pd-kv', doc.inputs.map(([label, value]) =>
                make('tr', '', [make('th', '', rich(label)),
                                make('td', '', rich(value))]))),
        ]),
        section('doc.basis', [list(doc.basis)]),
        make('section', 'pd-keep', [
            make('h2', '', [t('doc.diagram')]),
            picture,
            make('p', 'pd-foot', rich(doc.caption)),
        ]),
        section('doc.points', [
            ...(doc.table.note === '' ? [] : [make('p', '', rich(doc.table.note))]),
            make('table', 'pd-points', [make('thead', '', [head]),
                                        make('tbody', '', body)]),
            ...doc.table.footnotes.map(text => make('p', 'pd-foot', rich(text))),
        ]));
    if (doc.governing !== null) {
        parts.push(make('section', 'pd-keep', [
            make('h2', '', [doc.governing.title]),
            ...doc.governing.lines.map(text => make('p', '', rich(text))),
        ]));
    }
    parts.push(section('doc.limits', [list(doc.limits),
                                      make('p', '', rich(doc.validation))]));
    container.replaceChildren(...parts);
    await picture.decode();
}
