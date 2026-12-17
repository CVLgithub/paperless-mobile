/// <reference types="node" />
import { describe, it } from 'node:test'
import { expect } from '../../../../testing/expect'
import {
  buildPdfViewerShell,
  commandScript,
  findCounterLabel,
  parsePdfViewerMessage,
  partScripts,
  scriptJson,
  startScript,
} from '../viewerHtml'
import { VIEWER_RUNTIME } from '../viewerRuntime'

const config = {
  colors: { canvas: 'c', highlight: 'h', highlightActive: 'a' },
  insets: { top: 4, bottom: 8 },
}

/** Runs injected scripts against a stand-in for the page's `window`. */
function runScripts(scripts: string[]) {
  const parts: Record<string, string[]> = {}
  const starts: unknown[] = []
  const window = {
    __pvPut: (name: string, chunk: string) => (parts[name] ??= []).push(chunk),
    __pvStart: (value: unknown) => starts.push(value),
  }
  const results = scripts.map((script) => new Function('window', `return eval(${JSON.stringify(script)})`)(window))
  return { parts, starts, results }
}

describe('scriptJson', () => {
  it('round-trips and hides every "<" from the HTML parser', () => {
    const value = { code: '</script><!-- <script>x</script>', n: 1 }
    const json = scriptJson(value)
    expect(json.includes('<')).toBe(false)
    expect(JSON.parse(json)).toEqual(value)
  })
})

describe('buildPdfViewerShell', () => {
  it('is a small page: CSS, the early error handler and the runtime', () => {
    const html = buildPdfViewerShell({ css: 'x{} </style>', runtime: 'run()' })
    expect(html.match(/<\/script>/g)?.length).toBe(2)
    expect(html.match(/<\/style>/g)?.length).toBe(2)
    expect(html.includes('<script>run()</script>')).toBe(true)
  })

  it('rejects a runtime that would end its script element', () => {
    expect(() => buildPdfViewerShell({ css: '', runtime: '"</script>"' })).toThrow()
  })

  it('accepts the real runtime (no template-literal leftovers, valid JS)', () => {
    expect(VIEWER_RUNTIME.includes('${')).toBe(false)
    expect(() => new Function(VIEWER_RUNTIME)).not.toThrow()
  })
})

describe('partScripts / startScript', () => {
  it('hands text over in pieces that join up to the original', () => {
    const text = 'a("</script>")\n\u2028"\\' + 'x'.repeat(20)
    const scripts = partScripts('lib', text, 7)
    expect(scripts.length).toBe(Math.ceil(text.length / 7))
    const { parts, results } = runScripts(scripts)
    expect(parts.lib.join('')).toBe(text)
    expect(results.every((r) => r === true)).toBe(true)
  })

  it('sends nothing for empty text', () => {
    expect(partScripts('pdf', '')).toEqual([])
  })

  it('starts the page with its config', () => {
    const { starts, results } = runScripts([startScript(config)])
    expect(starts).toEqual([config])
    expect(results).toEqual([true])
  })

  it('does nothing on a page without the runtime', () => {
    const run = (script: string) => new Function('window', `return eval(${JSON.stringify(script)})`)({})
    expect(run(partScripts('pdf', 'JVBERi0=')[0])).toBe(true)
    expect(run(startScript(config))).toBe(true)
  })
})

describe('parsePdfViewerMessage', () => {
  it('reads known messages', () => {
    expect(parsePdfViewerMessage('{"type":"boot"}')).toEqual({ type: 'boot' })
    expect(parsePdfViewerMessage('{"type":"ready","pages":3}')).toEqual({ type: 'ready', pages: 3 })
    expect(parsePdfViewerMessage('{"type":"page","page":2,"pages":3}')).toEqual({ type: 'page', page: 2, pages: 3 })
    expect(parsePdfViewerMessage('{"type":"find","state":"found","current":1,"total":4,"query":"Miete"}')).toEqual({
      type: 'find',
      state: 'found',
      current: 1,
      total: 4,
      query: 'Miete',
    })
  })

  it('drops garbage and unknown values', () => {
    expect(parsePdfViewerMessage('not json')).toBe(null)
    expect(parsePdfViewerMessage('null')).toBe(null)
    expect(parsePdfViewerMessage('{"type":"other"}')).toBe(null)
    expect(parsePdfViewerMessage('{"type":"find","state":"weird","current":-2,"total":"x"}')).toEqual({
      type: 'find',
      state: null,
      current: 0,
      total: 0,
      query: '',
    })
  })
})

describe('commandScript', () => {
  it('hands the command to the page and evaluates to true', () => {
    expect(commandScript({ type: 'find', query: '</script>' })).toBe(
      'window.__pv && window.__pv.cmd({"type":"find","query":"\\u003c/script>"}); true;',
    )
  })
})

describe('findCounterLabel', () => {
  const result = (total: number, current: number, state: 'found' | 'notFound' | 'pending' = 'found') => ({
    state,
    current,
    total,
    query: 'Miete',
  })
  it('stays empty without a query', () => {
    expect(findCounterLabel('  ', null)).toBe('')
  })
  it('waits for a result of the current query', () => {
    expect(findCounterLabel('Miete', null)).toBe('…')
    expect(findCounterLabel('Mieter', result(3, 1))).toBe('…')
    expect(findCounterLabel('Miete', result(0, 0, 'pending'))).toBe('…')
  })
  it('counts hits or says there are none', () => {
    expect(findCounterLabel('Miete', result(12, 3))).toBe('3 von 12')
    expect(findCounterLabel('Miete', result(2, 0))).toBe('1 von 2')
    expect(findCounterLabel('Miete', result(0, 0, 'notFound'))).toBe('Keine Treffer')
  })
})
