import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { DataDetectorTypes, ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { File } from 'expo-file-system';
import { useTheme } from '../../../theme';
import { PDFJS_LIB, PDFJS_VIEWER, PDFJS_VIEWER_CSS, PDFJS_WORKER } from './pdfjsSources.generated';
import { VIEWER_RUNTIME } from './viewerRuntime';
import {
  buildPdfViewerShell,
  commandScript,
  parsePdfViewerMessage,
  partScripts,
  PDF_VIEWER_BASE_URL,
  PDF_VIEWER_MAX_BYTES,
  startScript,
  type PdfFindResult,
  type PdfViewerCommand,
  type PdfViewerInsets,
} from './viewerHtml';

/** pdf.js' scripts, in the order the page expects them */
const CODE_PARTS = [
  ['lib', PDFJS_LIB],
  ['worker', PDFJS_WORKER],
  ['viewer', PDFJS_VIEWER],
] as const;
/**
 * Without a sign of life from the page by then (shell parsed, script running),
 * the parent falls back to the system viewer; once it runs, pdf.js reports its
 * own errors and gets longer (slow devices, large files).
 */
const BOOT_TIMEOUT_MS = 20000;
const READY_TIMEOUT_MS = 60000;
/** sharp up to about 2x zoom on a 3x iPhone; larger canvases are scaled by CSS */
const MAX_CANVAS_PIXELS = 8388608;
/** WebView process crashes (memory) before giving up on pdf.js for this file */
const MAX_RELOADS = 1;
/**
 * No phone-number links in the text layer. Must be an array: Android hands the
 * prop to the native props parser unchanged, and a plain string crashes it.
 * Module constant, because iOS warns when the prop changes after mounting.
 */
const NO_DATA_DETECTORS: DataDetectorTypes[] = ['none'];

export interface PdfJsViewHandle {
  find: (query: string, options?: { again?: boolean; previous?: boolean }) => void;
  closeFind: () => void;
}

export interface PdfJsViewProps {
  /** `file://` URI of the cached PDF */
  fileUri: string;
  insets: PdfViewerInsets;
  /** pdf.js cannot show the file (too large, broken, WebView crash): show it another way */
  onFailure: (reason: string) => void;
  onReady?: (pages: number) => void;
  onFindResult?: (result: PdfFindResult) => void;
  onPageChange?: (page: number, pages: number) => void;
  /** a finger touched the page (dismisses the keyboard of the search field) */
  onInteract?: () => void;
}

/**
 * PDF view on pdf.js inside a WebView: pages fill the width, text search with
 * highlighted hits, pinch zoom with sharp redraws. Works offline (pdf.js is
 * embedded) and on Android, whose WebView cannot show PDFs itself.
 */
export const PdfJsView = forwardRef<PdfJsViewHandle, PdfJsViewProps>(function PdfJsView(
  { fileUri, insets, onFailure, onReady, onFindResult, onPageChange, onInteract },
  ref,
) {
  const { colors } = useTheme();
  // `useRef<WebView>` does not type-check against WebView 14 with @types/react 19.3
  const webRef = useRef<React.ComponentRef<typeof WebView>>(null);
  const [data, setData] = useState<{ uri: string; base64: string } | null>(null);
  const [booted, setBooted] = useState(false);
  const [ready, setReady] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let alive = true;
    const file = new File(fileUri);
    if (typeof file.size === 'number' && file.size > PDF_VIEWER_MAX_BYTES) {
      onFailure('too-large');
      return;
    }
    file
      .base64()
      .then((base64) => {
        if (alive) setData({ uri: fileUri, base64 });
      })
      .catch(() => {
        if (alive) onFailure('read-failed');
      });
    return () => {
      alive = false;
    };
  }, [fileUri, onFailure]);

  const base64 = data?.uri === fileUri ? data.base64 : null;
  // a small page; it loads while the file is read and then asks for its parts
  const source = useMemo(
    () => ({
      html: buildPdfViewerShell({
        css: PDFJS_VIEWER_CSS,
        runtime: VIEWER_RUNTIME,
      }),
      baseUrl: PDF_VIEWER_BASE_URL,
    }),
    [],
  );

  const send = useCallback((command: PdfViewerCommand) => {
    webRef.current?.injectJavaScript(commandScript(command));
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      find: (query, options) =>
        send({
          type: 'find',
          query,
          again: options?.again,
          previous: options?.previous,
        }),
      closeFind: () => send({ type: 'findClose' }),
    }),
    [send],
  );

  useEffect(() => {
    if (booted) send({ type: 'insets', top: insets.top, bottom: insets.bottom });
  }, [booted, insets.top, insets.bottom, send]);

  // hand pdf.js and the document to the page once both are there; once per
  // page load (`reloads` counts the loads after a crash)
  const startedLoad = useRef(-1);
  useEffect(() => {
    const web = webRef.current;
    if (!booted || base64 === null || !web || startedLoad.current === reloads) return;
    startedLoad.current = reloads;
    for (const [part, text] of CODE_PARTS) partScripts(part, text).forEach((script) => web.injectJavaScript(script));
    partScripts('pdf', base64).forEach((script) => web.injectJavaScript(script));
    web.injectJavaScript(
      startScript({
        colors: {
          canvas: colors.viewerCanvas,
          highlight: colors.findHighlight,
          highlightActive: colors.findHighlightActive,
        },
        insets: { top: insets.top, bottom: insets.bottom },
        maxCanvasPixels: MAX_CANVAS_PIXELS,
      }),
    );
  }, [booted, base64, reloads, colors.viewerCanvas, colors.findHighlight, colors.findHighlightActive, insets.top, insets.bottom]);

  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => onFailure(booted ? 'timeout' : 'no-boot'), booted ? READY_TIMEOUT_MS : BOOT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [booted, ready, reloads, onFailure]);

  const onMessage = (event: WebViewMessageEvent) => {
    const message = parsePdfViewerMessage(event.nativeEvent.data);
    if (!message) return;
    switch (message.type) {
      case 'boot':
        setBooted(true);
        break;
      case 'ready':
        setReady(true);
        onReady?.(message.pages);
        break;
      case 'rendered':
        setRendered(true);
        break;
      case 'page':
        onPageChange?.(message.page, message.pages);
        break;
      case 'find':
        onFindResult?.({
          state: message.state,
          current: message.current,
          total: message.total,
          query: message.query,
        });
        break;
      case 'interact':
        onInteract?.();
        break;
      case 'error':
        // errors after the first page are page-level problems pdf.js shows itself
        if (!rendered) onFailure(`pdfjs: ${message.message}`);
        break;
    }
  };

  const onCrash = () => {
    if (reloads >= MAX_RELOADS) {
      onFailure('crashed');
      return;
    }
    setBooted(false);
    setReady(false);
    setRendered(false);
    setReloads((n) => n + 1);
  };

  const onShouldStartLoadWithRequest = ({ url }: ShouldStartLoadRequest) => {
    if (url.startsWith(PDF_VIEWER_BASE_URL) || /^(about|blob|data):/i.test(url)) return true;
    // links inside the PDF open in Safari / the mail app, never inside the viewer
    if (/^(https?|mailto|tel):/i.test(url)) Linking.openURL(url).catch(() => undefined);
    return false;
  };

  return (
    <View style={[styles.flex, { backgroundColor: colors.viewerCanvas }]}>
      <WebView
        key={reloads}
        ref={webRef}
        source={source}
        originWhitelist={['*']}
        javaScriptEnabled
        onMessage={onMessage}
        onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
        onContentProcessDidTerminate={onCrash}
        onRenderProcessGone={onCrash}
        setSupportMultipleWindows={false}
        allowFileAccess={false}
        allowsLinkPreview={false}
        dataDetectorTypes={NO_DATA_DETECTORS}
        bounces={false}
        overScrollMode="never"
        textZoom={100}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        webviewDebuggingEnabled={__DEV__}
        style={[styles.flex, { backgroundColor: colors.viewerCanvas }]}
        containerStyle={{ backgroundColor: colors.viewerCanvas }}
      />
      {!rendered ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: colors.viewerCanvas }]}>
          <ActivityIndicator color={colors.textSecondary} />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
