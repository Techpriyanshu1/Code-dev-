import { useEffect, useRef } from 'react';
import { EditorState, Compartment } from '@codemirror/state';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLineGutter,
  highlightSpecialChars,
  drawSelection,
  highlightActiveLine,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
  HighlightStyle,
  indentUnit,
} from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches, openSearchPanel } from '@codemirror/search';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { php } from '@codemirror/lang-php';
import { json } from '@codemirror/lang-json';
import { xml } from '@codemirror/lang-xml';
import { markdown } from '@codemirror/lang-markdown';
import { sql } from '@codemirror/lang-sql';
import { tags } from '@lezer/highlight';

const lightHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#1b5cf0', fontWeight: '600' },
  { tag: [tags.string, tags.special(tags.string)], color: '#127a46' },
  { tag: tags.comment, color: '#7a8699', fontStyle: 'italic' },
  { tag: tags.number, color: '#b44c18' },
  { tag: [tags.function(tags.variableName), tags.labelName], color: '#5c3cc4' },
  { tag: [tags.typeName, tags.className, tags.tagName], color: '#0f5c8f' },
  { tag: tags.attributeName, color: '#8a5314' },
  { tag: tags.variableName, color: '#181c24' },
  { tag: tags.operator, color: '#3b4a62' },
  { tag: tags.bool, color: '#b44c18', fontWeight: '600' },
]);

const darkHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#7ca7ff', fontWeight: '600' },
  { tag: [tags.string, tags.special(tags.string)], color: '#7fd9a6' },
  { tag: tags.comment, color: '#6b7a90', fontStyle: 'italic' },
  { tag: tags.number, color: '#f2a27a' },
  { tag: [tags.function(tags.variableName), tags.labelName], color: '#c4b5fd' },
  { tag: [tags.typeName, tags.className, tags.tagName], color: '#7dd3fc' },
  { tag: tags.attributeName, color: '#fcd34d' },
  { tag: tags.variableName, color: '#e6ecf5' },
  { tag: tags.operator, color: '#9fb0c8' },
  { tag: tags.bool, color: '#f2a27a', fontWeight: '600' },
]);

function getLanguageExtension(filePath: string) {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return html();
  if (lower.endsWith('.css')) return css();
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.jsx')) {
    return javascript({ typescript: lower.endsWith('.ts') || lower.endsWith('.tsx'), jsx: lower.endsWith('.tsx') || lower.endsWith('.jsx') });
  }
  if (lower.endsWith('.py')) return python();
  if (lower.endsWith('.php')) return php();
  if (lower.endsWith('.json')) return json();
  if (lower.endsWith('.xml') || lower.endsWith('.svg')) return xml();
  if (lower.endsWith('.md')) return markdown();
  if (lower.endsWith('.sql')) return sql();
  return [];
}

interface CodeMirrorEditorProps {
  value: string;
  filePath: string;
  isDark: boolean;
  fontSize: number;
  tabSize: number;
  showLineNumbers: boolean;
  wordWrap: boolean;
  readOnly?: boolean;
  onChange?: (val: string) => void;
  onSave?: () => void;
  onRun?: () => void;
  editorRef?: React.MutableRefObject<EditorView | null>;
}

export function CodeMirrorEditor({
  value,
  filePath,
  isDark,
  fontSize,
  tabSize,
  showLineNumbers,
  wordWrap,
  readOnly = false,
  onChange,
  onSave,
  onRun,
  editorRef,
}: CodeMirrorEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onRunRef = useRef(onRun);
  const lastFileRef = useRef(filePath);

  const langComp = useRef(new Compartment());
  const themeComp = useRef(new Compartment());
  const wrapComp = useRef(new Compartment());
  const lineComp = useRef(new Compartment());
  const tabComp = useRef(new Compartment());
  const roComp = useRef(new Compartment());

  useEffect(() => {
    onChangeRef.current = onChange;
    onSaveRef.current = onSave;
    onRunRef.current = onRun;
  }, [onChange, onSave, onRun]);

  useEffect(() => {
    if (!hostRef.current) return;

    const customKeys = keymap.of([
      {
        key: 'Mod-s',
        run: () => {
          onSaveRef.current?.();
          return true;
        },
      },
      {
        key: 'Mod-Enter',
        run: () => {
          onRunRef.current?.();
          return true;
        },
      },
      indentWithTab,
    ]);

    const state = EditorState.create({
      doc: value,
      extensions: [
        customKeys,
        highlightSpecialChars(),
        history(),
        foldGutter(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        highlightSelectionMatches(),
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
        ]),
        langComp.current.of(getLanguageExtension(filePath)),
        themeComp.current.of([
          syntaxHighlighting(isDark ? darkHighlight : lightHighlight),
          EditorView.theme(
            {
              '&': {
                fontSize: `${fontSize}px`,
                color: isDark ? '#e6ecf5' : '#181c24',
              },
              '.cm-content': {
                caretColor: isDark ? '#6c9bff' : '#1b5cf0',
                padding: '12px 0',
              },
              '.cm-activeLine': {
                backgroundColor: isDark ? 'rgba(108, 155, 255, 0.08)' : 'rgba(27, 92, 240, 0.05)',
              },
              '.cm-activeLineGutter': {
                backgroundColor: isDark ? 'rgba(108, 155, 255, 0.1)' : 'rgba(27, 92, 240, 0.07)',
                color: isDark ? '#e6ecf5' : '#181c24',
              },
              '.cm-selectionBackground, ::selection': {
                backgroundColor: isDark ? 'rgba(108, 155, 255, 0.25) !important' : 'rgba(27, 92, 240, 0.18) !important',
              },
            },
            { dark: isDark }
          ),
        ]),
        wrapComp.current.of(wordWrap ? EditorView.lineWrapping : []),
        lineComp.current.of(showLineNumbers ? lineNumbers() : []),
        tabComp.current.of([EditorState.tabSize.of(tabSize), indentUnit.of(' '.repeat(tabSize))]),
        roComp.current.of(EditorState.readOnly.of(readOnly)),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current?.(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    if (editorRef) editorRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
      if (editorRef) editorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reconfigure dynamic settings
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        langComp.current.reconfigure(getLanguageExtension(filePath)),
        themeComp.current.reconfigure([
          syntaxHighlighting(isDark ? darkHighlight : lightHighlight),
          EditorView.theme(
            {
              '&': {
                fontSize: `${fontSize}px`,
                color: isDark ? '#e6ecf5' : '#181c24',
              },
              '.cm-content': {
                caretColor: isDark ? '#6c9bff' : '#1b5cf0',
                padding: '12px 0',
              },
              '.cm-activeLine': {
                backgroundColor: isDark ? 'rgba(108, 155, 255, 0.08)' : 'rgba(27, 92, 240, 0.05)',
              },
              '.cm-activeLineGutter': {
                backgroundColor: isDark ? 'rgba(108, 155, 255, 0.1)' : 'rgba(27, 92, 240, 0.07)',
                color: isDark ? '#e6ecf5' : '#181c24',
              },
            },
            { dark: isDark }
          ),
        ]),
        wrapComp.current.reconfigure(wordWrap ? EditorView.lineWrapping : []),
        lineComp.current.reconfigure(showLineNumbers ? lineNumbers() : []),
        tabComp.current.reconfigure([EditorState.tabSize.of(tabSize), indentUnit.of(' '.repeat(tabSize))]),
        roComp.current.reconfigure(EditorState.readOnly.of(readOnly)),
      ],
    });
  }, [filePath, isDark, fontSize, tabSize, showLineNumbers, wordWrap, readOnly]);

  // Sync external document changes (switching files / reopening)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const currentDoc = view.state.doc.toString();
    if (filePath !== lastFileRef.current || (readOnly && currentDoc !== value)) {
      lastFileRef.current = filePath;
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value },
      });
    } else if (currentDoc !== value && !view.hasFocus) {
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value },
      });
    }
  }, [value, filePath, readOnly]);

  return <div ref={hostRef} className="h-full w-full overflow-hidden" />;
}

export function triggerEditorSearch(view: EditorView | null) {
  if (view) {
    openSearchPanel(view);
  }
}

export function triggerEditorGoToLine(view: EditorView | null, lineNum: number) {
  if (!view) return;
  const clamped = Math.min(Math.max(1, lineNum), view.state.doc.lines);
  const line = view.state.doc.line(clamped);
  view.dispatch({
    selection: { anchor: line.from },
    scrollIntoView: true,
  });
  view.focus();
}
